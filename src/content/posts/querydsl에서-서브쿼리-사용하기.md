---
title: "QueryDsl에서 서브쿼리 사용하기"
description: "최근에 비슷한 유형의 일들만 하다보니 글을 쓸만한 주제가 없었는데, 마침 지금 개발하고있는 부분에서 QueryDsl의 서브쿼리를 사용할일이 생겨서 개발하면서 알게된 점들을 간략하게나마 정리해본다.…"
pubDate: 2021-09-13
category: "Spring"
tags: ["JPA", "JPQL", "queryDSL"]
tistoryId: "70"
originalUrl: "https://www-swpro-com.tistory.com/70"
---

최근에 비슷한 유형의 일들만 하다보니 글을 쓸만한 주제가 없었는데, 마침 지금 개발하고있는 부분에서 QueryDsl의 서브쿼리를 사용할일이 생겨서 개발하면서 알게된 점들을 간략하게나마 정리해본다.

먼저 QueryDsl에서 서브쿼리는 <strong>인라인뷰(from절 서브쿼리)를 제외</strong>하고는 사용할 수 있도록 지원하고 있으며 개인적인 생각으로 from절 서브쿼리는 대부분의 경우에 join을 통해 해결할 수 있다고 생각하기 때문에 지원하지 않는다고해서 문제가 되지는 않는다고 생각한다.

QueryDsl의 의존성은 다음과 같이 추가해주면 된다.

```xml
<dependency> <!-- QueryDsl JPA 라이브러리 -->
<groupId>com.querydsl</groupId>
<artifactId>querydsl-apt</artifactId>
<version>${querydsl.version}</version>
<scope>provided</scope>
</dependency>

<dependency> <!-- Q도메인 생성 라이브러리 -->
<groupId>com.querydsl</groupId>
<artifactId>querydsl-jpa</artifactId>
<version>${querydsl.version}</version>
</dependency>
```

QueryDsl에서 DTO사용에 관한건 이전에 작성했던 내용을 보면 될 것 같고,

[Querydsl에서 DTO를 사용하는 방법 개발을 하고 있는데, 서로 연관 관계가 없는 테이블간에 데이터를 가져와야 할 일이 있었다, 각 Entity들에 @OneToMany나 @ManyToOne 어노테이션을 이용해 데이터를 가져오는 방법도 고려해보았으나, 위 www-swpro-com.tistory.com](https://www-swpro-com.tistory.com/9)

Expressions.as는 alias를 추가해주는 기능으로 Expressions클래스내에선언되어있다. 외에 클래스 내에 template 메소드를 사용할 수도있는 것 같은데 나는 as메소드를 사용했다.

또 서브쿼리를 만들 수 있게해주는 JPAExpressions객체에는 select 외에 selectDistinct, selectZero등의 메소드도 있어서 상황에 따라 사용할 수 있을 것 같다.
