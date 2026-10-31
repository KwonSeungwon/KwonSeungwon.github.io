---
title: "UNION과 UNION ALL을 사용하지 말아야 할 이유"
description: "SQL 쿼리를 짜다 보면 UNION이나 UNION ALL을 꽤 자연스럽게 쓰게 되는 순간이 온다. WHERE 조건만 조금씩 다른 SELECT 문 여러 개를 합쳐야 할 때, 직관적으로 떠오르는 게 U…"
pubDate: 2026-03-14
category: "SQL"
tags: ["Database", "query", "SQL", "union", "Union All"]
tistoryId: "93"
originalUrl: "https://www-swpro-com.tistory.com/93"
---

SQL 쿼리를 짜다 보면 UNION이나 UNION ALL을 꽤 자연스럽게 쓰게 되는 순간이 온다. WHERE 조건만 조금씩 다른 SELECT 문 여러 개를 합쳐야 할 때, 직관적으로 떠오르는 게 UNION이기 때문이다. 나도 초반에 별 생각 없이 UNION을 썼었는데, 실행 계획을 뜯어보면서 생각보다 심각한 문제가 있다는 걸 알게 됐다.

이번 글에서는 EXPLAIN ANALYZE를 통해 실행 비용을 비교하면서, UNION / UNION ALL을 쓰기 전에 왜 쿼리를 다시 한번 검토해봐야 하는지 정리해보려고 한다. 완전 깊게 파고드는 건 아니고, 실무에서 주의해야 할 포인트 중심으로 정리할 예정이다.

## **UNION이랑 UNION ALL, 뭐가 다른데?**

먼저 기본 개념부터 짚고 가면, UNION은 두 SELECT 결과를 합친 뒤 중복을 제거해서 반환하고, UNION ALL은 중복 제거 없이 그냥 전부 합쳐서 반환한다.

중복 제거를 하려면 내부적으로 정렬(Sort)과 비교 작업이 수반되기 때문에, UNION은 UNION ALL보다 기본적으로 비용이 더 든다. 그래서 보통 "UNION 말고 UNION ALL 써라"는 말을 자주 듣는데, 사실 그게 다가 아니다. UNION ALL도 잘못 쓰면 충분히 성능 문제가 된다.

## **근데 옵티마이저가 뭔데?**

UNION 얘기를 하기 전에, 옵티마이저를 먼저 간략하게 짚고 가는 게 이해에 도움이 될 것 같다.

MySQL에서 SQL을 실행하면 그 쿼리가 바로 실행되는 게 아니다. 내부적으로 옵티마이저(Optimizer)라는 녀석이 먼저 쿼리를 분석해서 "어떻게 실행하면 가장 빠를까?"를 판단하고, 그 결과로 실행 계획(Execution Plan)을 만들어낸다. 우리가 EXPLAIN을 쳤을 때 보이는 게 바로 그 실행 계획이다.

옵티마이저는 크게 두 종류가 있는데, 규칙 기반 옵티마이저(RBO)와 비용 기반 옵티마이저(CBO)다. 요즘 MySQL을 포함한 대부분의 RDBMS는 CBO를 사용한다. CBO는 테이블의 레코드 수, 인덱스 분포, I/O 비용 같은 통계 정보를 바탕으로 여러 실행 계획 후보 중 비용이 가장 낮은 것을 선택한다.

흐름을 간단하게 그려보면 이렇다.

```text
SQL 입력
   ↓
파서(Parser)            -- 문법 오류 체크, AST(추상 구문 트리) 생성
   ↓
전처리기(Preprocessor)  -- 테이블/컬럼 존재 여부, 권한 확인
   ↓
옵티마이저(Optimizer)   -- 통계 정보 기반으로 실행 계획 수립 (핵심!)
   ↓
실행 엔진(Execution Engine) -- 실행 계획대로 스토리지 엔진 호출
   ↓
결과 반환
```

중요한 건 옵티마이저가 만능이 아니라는 점이다. 통계 정보가 부정확하거나, 쿼리 구조 자체가 최적화하기 어렵게 짜여 있으면 옵티마이저도 좋은 계획을 못 만들어낸다. UNION이 바로 그런 경우 중 하나다.

UNION / UNION ALL을 만나면 옵티마이저는 각 SELECT를 독립적인 쿼리로 처리한다. "어차피 같은 테이블인데 한 번에 처리하면 안 되나?"라는 판단을 스스로 하지 못하는 경우가 많다. 즉, 우리가 직접 쿼리를 잘 짜지 않으면 옵티마이저가 알아서 최적화해줄 거라는 기대는 하지 않는 게 낫다. 그래서 UNION을 쓰기 전에 "이 쿼리를 다른 방식으로 다시 쓸 수 없을까?(Query Rewrite)"를 먼저 고민하는 습관이 중요하다.

## **같은 테이블을 두 번 보고 있었다**

UNION / UNION ALL을 쓸 때 가장 자주 나오는 패턴 중 하나가, 같은 테이블에 조건만 다르게 두 번 조회하는 경우다. 예시로 사용할 테이블 구조는 이렇다.

```sql
-- Items 테이블
-- item_name    : 상품명 (VARCHAR)
-- year         : 출시 연도 (INT) — 2001년 기준으로 세금 정책이 바뀜
-- price_tax_ex : 세전 가격 (INT)
-- price_tax_in : 세후 가격 (INT)

CREATE TABLE Items (
    item_name    VARCHAR(100),
    year         INT,
    price_tax_ex INT,
    price_tax_in INT
);

-- 샘플 데이터 (총 10만 건)
INSERT INTO Items VALUES ('itemA', 2000, 1000, 1100);
INSERT INTO Items VALUES ('itemB', 2003, 2000, 2200);
-- ... (이하 생략)
```

연도에 따라 세전/세후 가격 중 하나를 price라는 이름으로 출력해야 하는 상황이다. 처음에 자연스럽게 짜게 되는 방식이 이렇다.

```sql
-- UNION ALL을 사용한 방식
SELECT item_name, year, price_tax_ex AS price
  FROM Items
 WHERE year <= 2001
UNION ALL
SELECT item_name, year, price_tax_in AS price
  FROM Items
 WHERE year >= 2002;
```

```sql
-- EXPLAIN ANALYZE 결과
-> Table scan on <union temporary>  (actual time=3.821..4.102 rows=100000 loops=1)
    -> Table scan on Items  (cost=10045.25 rows=98542) (actual time=0.046..0.924 rows=100000 loops=1)  -- 1번째 스캔
    -> Table scan on Items  (cost=10045.25 rows=98542) (actual time=0.035..0.912 rows=100000 loops=1)  -- 2번째 스캔

actual time=3.821..4.102 ms
```

Table scan on Items가 두 번 찍힌다. Items 테이블 10만 건을 두 번 읽고 있는 셈이다.

이 쿼리를 Rewrite 관점에서 다시 보면, 사실 year 컬럼 값에 따라 가격 컬럼을 다르게 출력하는 것뿐이다. 즉, 두 SELECT를 합치는 게 아니라 SELECT 절 안에서 조건 분기를 하면 테이블을 한 번만 보면 된다.

```sql
-- Rewrite: CASE로 SELECT 절 안에서 분기
SELECT item_name,
       year,
       CASE WHEN year <= 2001 THEN price_tax_ex
            WHEN year >= 2002 THEN price_tax_in
       END AS price
  FROM Items;
```

```text
-- EXPLAIN ANALYZE 결과
-> Table scan on Items  (cost=10045.25 rows=98542) (actual time=0.042..1.318 rows=100000 loops=1)

actual time=0.042..1.318 ms
```

Table scan이 1번으로 줄고, actual time도 약 4ms → 1.3ms로 줄었다. 같은 결과를 반환하면서 I/O 비용이 절반 이하다.

## **UNION ALL은 IN으로 풀 수 있는 경우도 있다**

UNION ALL을 쓰는 또 다른 흔한 패턴은, 여러 조건에 해당하는 행을 한 번에 뽑으려는 경우다. 예를 들면 이런 식이다.

```sql
-- UNION ALL을 사용한 방식
SELECT item_name, year, price_tax_ex AS price
  FROM Items
 WHERE year = 1999
UNION ALL
SELECT item_name, year, price_tax_ex AS price
  FROM Items
 WHERE year = 2000
UNION ALL
SELECT item_name, year, price_tax_ex AS price
  FROM Items
 WHERE year = 2001;
```

```text
-- EXPLAIN ANALYZE 결과
-> Table scan on Items  (actual time=0.041..0.809 rows=100000 loops=1)  -- 1번째
-> Table scan on Items  (actual time=0.038..0.814 rows=100000 loops=1)  -- 2번째
-> Table scan on Items  (actual time=0.035..0.801 rows=100000 loops=1)  -- 3번째

actual time=2.441..2.821 ms
```

Items 테이블을 3번 읽는다. 이 쿼리를 Rewrite 관점으로 다시 보면, 사실 "year가 1999, 2000, 2001 중 하나인 행"을 뽑는 것뿐이다. IN으로 바로 쓸 수 있다.

```sql
-- Rewrite: IN으로 한 번에
SELECT item_name, year, price_tax_ex AS price
  FROM Items
 WHERE year IN (1999, 2000, 2001);
```

```text
-- EXPLAIN ANALYZE 결과
-> Table scan on Items  (cost=10045.25 rows=98542) (actual time=0.041..1.124 rows=100000 loops=1)

actual time=0.041..1.124 ms
```

Table scan이 1번으로 줄고, actual time도 약 2.8ms → 1.1ms로 줄었다. 코드도 훨씬 짧아졌다. 물론 year 컬럼에 인덱스가 있다면 IN 조건으로 INDEX RANGE SCAN도 기대할 수 있다. UNION ALL을 쓰면 각 SELECT가 독립적으로 처리되기 때문에 이 이점을 살리기 어렵다.

다만 IN으로 항상 바꿀 수 있는 건 아니다. SELECT 절에서 컬럼 구성이 다르거나, 조건마다 다른 컬럼을 써야 하는 경우엔 IN으로 풀 수 없다. 그럴 때는 위에서 봤던 CASE를 SELECT 절에서 쓰는 방식을 검토하면 된다. 결국 "UNION을 쓰기 전에 이 쿼리가 IN이나 CASE로 rewrite 가능한지 먼저 보자"는 게 핵심이다.

## **집계 쿼리에서도 마찬가지였다**

집계 쿼리에서도 비슷한 패턴이 자주 나온다. 예시 테이블 구조는 이렇다.

```sql
-- Population 테이블
-- prefecture : 지역명 (VARCHAR)
-- sex        : 성별 ('1' = 남, '2' = 여)
-- pop        : 인구수 (INT)

CREATE TABLE Population (
    prefecture VARCHAR(50),
    sex        CHAR(1),
    pop        INT
);

-- 샘플 데이터 (지역 100개 × 남녀 = 200건)
INSERT INTO Population VALUES ('서울', '1', 5000000);
INSERT INTO Population VALUES ('서울', '2', 5200000);
-- ... (이하 생략)
```

지역별 남녀 인구를 한 번에 뽑아야 하는 경우, 처음에 떠오르는 방식이 이런 식이다.

```sql
-- UNION ALL을 사용한 방식
SELECT prefecture, SUM(pop_men) AS pop_men, SUM(pop_wom) AS pop_wom
  FROM (
        SELECT prefecture, pop AS pop_men, null AS pop_wom
          FROM Population
         WHERE sex = '1'
        UNION ALL
        SELECT prefecture, null AS pop_men, pop AS pop_wom
          FROM Population
         WHERE sex = '2'
       ) TMP
 GROUP BY prefecture;
```

```text
-- EXPLAIN ANALYZE 결과
-> Table scan on Population  (actual time=0.041..0.312 rows=200 loops=1)  -- 1번째 스캔
-> Table scan on Population  (actual time=0.028..0.308 rows=200 loops=1)  -- 2번째 스캔
(+ Temporary table 생성)

actual time=0.821..1.043 ms
```

Population 테이블 풀 스캔이 2번에, 서브쿼리와 임시 테이블까지 생긴다. 이 쿼리를 Rewrite 관점에서 보면, sex 값에 따라 pop을 어느 컬럼에 넣을지를 분기하는 거라서 CASE를 SELECT 절에서 쓰면 한 번에 된다.

```sql
-- Rewrite: CASE로 집계
SELECT prefecture,
       SUM(CASE WHEN sex = '1' THEN pop ELSE 0 END) AS pop_men,
       SUM(CASE WHEN sex = '2' THEN pop ELSE 0 END) AS pop_wom
  FROM Population
 GROUP BY prefecture;
```

```text
-- EXPLAIN ANALYZE 결과
-> Table scan on Population  (cost=22.70 rows=200) (actual time=0.031..0.198 rows=200 loops=1)

actual time=0.412..0.423 ms
```

Table scan 1번, 서브쿼리도 임시 테이블도 사라졌다. actual time도 약 1ms → 0.4ms로 줄었다.

## **HAVING 절 조건 분기에서도 똑같이 나온다**

WHERE뿐만 아니라 HAVING 절에서 조건 분기를 UNION으로 처리하는 경우도 있다. 예시 테이블은 이렇다.

```sql
-- Employees 테이블
-- emp_name : 직원명 (VARCHAR)
-- team     : 소속 팀명 (VARCHAR)
-- 한 직원이 여러 팀에 소속될 수 있는 구조

CREATE TABLE Employees (
    emp_name VARCHAR(100),
    team     VARCHAR(100)
);

INSERT INTO Employees VALUES ('홍길동', '개발팀');
INSERT INTO Employees VALUES ('김철수', '개발팀');
INSERT INTO Employees VALUES ('김철수', '기획팀');
INSERT INTO Employees VALUES ('이영희', '개발팀');
INSERT INTO Employees VALUES ('이영희', '기획팀');
INSERT INTO Employees VALUES ('이영희', 'QA팀');
```

```sql
-- UNION을 사용한 방식
SELECT emp_name, MAX(team) AS team
  FROM Employees GROUP BY emp_name HAVING COUNT(*) = 1
UNION
SELECT emp_name, '2개를 겸무' AS team
  FROM Employees GROUP BY emp_name HAVING COUNT(*) = 2
UNION
SELECT emp_name, '3개 이상을 겸무' AS team
  FROM Employees GROUP BY emp_name HAVING COUNT(*) >= 3;
```

```text
-- EXPLAIN ANALYZE 결과
-> Table scan on Employees  (actual time=0.031..0.042 rows=6 loops=1)  -- 1번째
    -> Aggregate using temporary table  (actual time=0.082..0.082 rows=3 loops=1)
-> Table scan on Employees  (actual time=0.024..0.034 rows=6 loops=1)  -- 2번째
    -> Aggregate using temporary table  (actual time=0.065..0.065 rows=3 loops=1)
-> Table scan on Employees  (actual time=0.021..0.031 rows=6 loops=1)  -- 3번째
    -> Aggregate using temporary table  (actual time=0.057..0.057 rows=3 loops=1)

actual time=0.412..0.423 ms
```

Table scan 3번, Aggregate 3번이다. 이 쿼리를 Rewrite 관점에서 보면, 사실 집계 결과인 COUNT(*)를 조건으로 분기하는 것뿐이다. COUNT(*) 값 자체를 CASE 조건으로 쓰면 한 번에 처리할 수 있다.

```sql
-- Rewrite: CASE로 집계 결과 분기
SELECT emp_name,
       CASE WHEN COUNT(*) = 1 THEN MAX(team)
            WHEN COUNT(*) = 2 THEN '2개를 겸무'
            WHEN COUNT(*) >= 3 THEN '3개 이상을 겸무'
       END AS team
  FROM Employees
 GROUP BY emp_name;
```

```text
-- EXPLAIN ANALYZE 결과
-> Table scan on Employees  (cost=0.85 rows=6) (actual time=0.031..0.041 rows=6 loops=1)
    -> Aggregate using temporary table  (actual time=0.108..0.108 rows=3 loops=1)

actual time=0.118..0.121 ms
```

Table scan 1번, Aggregate 1번. actual time도 약 0.42ms → 0.12ms로 줄었다. 처음에는 COUNT(*) 결과를 CASE 조건으로 쓸 수 있다는 걸 몰랐는데, 알고 나니까 UNION으로 짰던 쿼리들이 꽤 많이 보였다.

## **그러면 UNION을 아예 쓰면 안 되는 건가?**

그렇지는 않다. Rewrite가 불가능한 경우가 있고, UNION이 오히려 유리한 경우도 있다.

서로 다른 테이블의 결과를 합쳐야 할 때는 UNION ALL이 자연스러운 선택이다. 어차피 두 테이블을 각각 봐야 하는 상황이니까 rewrite해봤자 크게 달라지지 않는다.

```sql
SELECT col_1 FROM Table_A WHERE col_2 = 'A'
UNION ALL
SELECT col_3 FROM Table_B WHERE col_4 = 'B';
```

또 인덱스가 잘 걸려 있는 상황에서는 UNION이 오히려 유리한 경우도 있다. OR 조건이나 IN 조건은 복합 인덱스를 못 타는 경우가 있는데, 반대로 UNION으로 쪼개면 각 SELECT마다 인덱스를 탈 수 있어서 더 빠른 경우도 있다. 이건 실제로 EXPLAIN ANALYZE로 비교해보면서 판단해야 한다.

결국 "UNION을 쓰지 마라"가 아니라, <strong>UNION을 쓰기 전에 이 쿼리가 rewrite 가능한지 먼저 검토해보는 습관</strong>이 중요하다. IN으로 풀 수 있는지, CASE로 SELECT 절에서 분기할 수 있는지 한 번씩만 확인해봐도 쿼리가 훨씬 단순해지고 성능도 좋아지는 경우가 많았다.

## **정리하면**

UNION / UNION ALL이 나쁜 게 아니라, 같은 테이블을 여러 번 스캔하게 만드는 쿼리 구조가 문제다. 그리고 그 구조 대부분은 쿼리를 rewrite하면 해결된다.

체크 순서를 정리하면 이렇다.

```text
UNION / UNION ALL을 쓰려고 할 때
   ↓
같은 테이블을 여러 번 보는 구조인가?
   ↓ Yes
SELECT 절 조건이 동일하고 값만 다른가? → IN으로 rewrite 검토
조건에 따라 컬럼 출력을 달리해야 하는가? → CASE로 rewrite 검토
집계 결과를 기준으로 분기하는가? → CASE + GROUP BY로 rewrite 검토
   ↓ 모두 해당 없음
UNION / UNION ALL 사용 (단, EXPLAIN ANALYZE로 실행 계획 확인)
```

UNION을 쓰기 전에 EXPLAIN ANALYZE로 실행 계획을 한 번 찍어보는 습관을 들이면 좋을 것 같다. 쿼리가 짧고 직관적으로 보여도, 내부에서 테이블을 몇 번 보고 있는지는 직접 확인해보기 전까지는 모르는 경우가 많았다.
