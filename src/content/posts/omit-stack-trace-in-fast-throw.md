---
title: "운영 서버의 NullPointerException에 스택 트레이스가 없던 이유"
description: "오래 돈 JVM에서 같은 자리의 NPE가 반복되면 C2가 스택 없는 예외 객체를 재사용한다. 직접 재현하고 JIT 로그로 확인한 OmitStackTraceInFastThrow 이야기."
pubDate: 2026-12-27
category: "Java"
tags: ["JVM", "JIT", "NullPointerException", "트러블슈팅"]
draft: false
---

웹훅을 받아 처리하는 서버에서 에러 알림이 왔다. 그런데 내용이 `java.lang.NullPointerException` 한 줄이 전부였다. 메시지도 없고 `at ...`으로 시작하는 스택 트레이스도 없었다. 어느 클래스 몇 번째 줄에서 났는지 모르니 고칠 곳도 찾을 수 없었다.

처음엔 알림 포맷이 스택을 잘라 먹었나 싶었다. 그런데 원인은 JVM 쪽에 있었다. 그 서버는 몇 달째 재기동 없이 돌고 있었고 같은 자리에서 NPE가 계속 나고 있었다. HotSpot JVM에는 같은 자리에서 NPE가 반복되면 스택 트레이스를 아예 채우지 않는 최적화가 있다. 옵션 이름은 `OmitStackTraceInFastThrow`이고 기본으로 켜져 있다.

## 직접 재현해 보기

정말 그런지 작은 코드로 확인했다. `memo`가 null인 주문으로 `memo().length()`를 20만 번 부르고 NPE를 잡을 때마다 스택 길이를 본다.

```java
public class FastThrow {
    record Order(String memo) {}

    static int memoLength(Order o) {
        return o.memo().length();   // memo가 null이면 NPE
    }

    public static void main(String[] args) {
        Order bad = new Order(null);
        for (int i = 1; i <= 200_000; i++) {
            try {
                memoLength(bad);
            } catch (NullPointerException e) {
                if (i == 1 || e.getStackTrace().length == 0) {
                    System.out.printf("#%d msg=%s, stack=%d%n", i, e.getMessage(), e.getStackTrace().length);
                    if (e.getStackTrace().length == 0) {
                        // 다음에 잡히는 예외와 같은 객체인지 확인
                        try { memoLength(bad); } catch (NullPointerException e2) {
                            System.out.println("same instance? " + (e == e2));
                        }
                        return;
                    }
                }
            }
        }
        System.out.println("끝까지 스택이 살아 있음");
    }
}
```

JDK 17(Temurin 17.0.13)에서 돌린 결과다.

```text
#1 msg=Cannot invoke "String.length()" because the return value of "FastThrow$Order.memo()" is null, stack=2
#6410 msg=null, stack=0
same instance? true
```

첫 번째 NPE는 멀쩡하다. JDK 15부터 기본으로 켜진 친절한 메시지(Helpful NullPointerExceptions)까지 붙어 있다. 그런데 6,410번째부터는 메시지가 null이고 스택이 0줄이다. 그다음에 잡은 예외와 `==`로 비교하면 true가 나온다. 매번 새로 만든 예외가 아니라 **객체 하나를 계속 던지고 있다**는 뜻이다.

몇 번째부터 사라지는지는 돌릴 때마다 조금씩 달랐다. 세 번 더 돌렸더니 6,385번째, 6,386번째, 6,390번째였고 JDK 21에서는 5,202번째였다.

옵션을 끄고 돌리면 20만 번 내내 스택이 남는다.

```bash
java -XX:-OmitStackTraceInFastThrow FastThrow
# #1 msg=Cannot invoke "String.length()" ..., stack=2
# 끝까지 스택이 살아 있음
```

## 몇천 번째에 무슨 일이 생기나

숫자가 몇천 근처인 데는 이유가 있다. JVM은 처음부터 코드를 기계어로 바꾸지 않는다. 처음엔 인터프리터로 돌리다가 자주 불리는 메서드만 JIT 컴파일러가 컴파일한다. HotSpot에는 빨리 컴파일하는 C1과 오래 걸려도 공격적으로 최적화하는 C2가 있고 호출 횟수가 쌓이면 C1에서 C2로 올라간다.

`-XX:+PrintCompilation`을 붙여서 `memoLength`가 어떻게 컴파일되는지 봤다.

```text
 32  110   3   FastThrow::memoLength (8 bytes)
 68  121   4   FastThrow::memoLength (8 bytes)
 69  110   3   FastThrow::memoLength (8 bytes)   made not entrant
 69  121   4   FastThrow::memoLength (8 bytes)   made not entrant
 69  122   4   FastThrow::memoLength (8 bytes)
```

세 번째 숫자가 컴파일 단계다. 3은 C1, 4는 C2다. C1으로 한 번(110), C2로 한 번(121) 컴파일했는데 C2 첫 결과물이 곧바로 버려지고(made not entrant) C2로 다시 컴파일했다(122). 스택이 사라지는 건 이 두 번째 C2 결과물이 돌기 시작한 뒤부터다.

<figure>
<svg class="ft" viewBox="0 0 460 376" width="460" role="img" aria-label="memoLength 메서드가 인터프리터, C1, C2 1차, C2 2차 순서로 실행되는 과정. C2 2차 컴파일본부터 스택이 0줄이 된다">
<style>
.ft{--bad:#c62828;--bad-soft:#fdecec;font-family:var(--font-sans);margin-inline:auto}
:root[data-theme='dark'] .ft{--bad:#ff7a7a;--bad-soft:#2e1617}
@media (prefers-color-scheme: dark){:root:not([data-theme='light']) .ft{--bad:#ff7a7a;--bad-soft:#2e1617}}
.ft text{font-size:13px;fill:var(--fg)}
.ft .mono{font-family:var(--font-mono);font-size:11px}
.ft .small{font-size:12px}
.ft .muted{fill:var(--fg-muted)}
.ft .ta{fill:var(--accent)}
.ft .tx{fill:var(--bad)}
.ft .bold{font-weight:650}
.ft .box{fill:var(--bg-subtle);stroke:var(--border)}
.ft .box-x{fill:var(--bad-soft);stroke:var(--bad)}
.ft .inner{fill:var(--bg);stroke:var(--border)}
.ft .pill-a{fill:var(--accent-soft);stroke:var(--accent)}
.ft .pill-x{fill:var(--bad-soft);stroke:var(--bad)}
.ft .lg{stroke:var(--fg-muted);stroke-width:1.2;fill:none}
.ft .la{stroke:var(--accent);stroke-width:1.5;fill:none}
.ft .lx{stroke:var(--bad);stroke-width:1.5;fill:none}
.ft .mg{fill:var(--fg-muted)}
.ft .ma{fill:var(--accent)}
.ft .mx{fill:var(--bad)}
.ft .rail{stroke:var(--border);stroke-width:2}
.ft .gap{stroke:var(--border);stroke-width:2;stroke-dasharray:3 4}
.ft .dot{fill:var(--bg);stroke:var(--fg-muted);stroke-width:1.5}
.ft .dot-a{fill:var(--accent)}
.ft .dot-x{fill:var(--bad)}
.ft .sep{stroke:var(--border);stroke-dasharray:4 4}
</style>
<defs>
<marker id="n1-g" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="mg" d="M0,0L8,4L0,8z"/></marker>
</defs>
<rect class="box" x="20" y="10" width="320" height="62" rx="8"/>
<text x="36" y="35" class="bold">인터프리터</text>
<text x="36" y="56" class="small muted">바이트코드를 한 줄씩 실행한다</text>
<rect class="pill-a" x="355" y="27" width="90" height="28" rx="14"/>
<text x="400" y="46" text-anchor="middle" class="small bold ta">스택 2줄</text>
<line class="lg" x1="180" y1="72" x2="180" y2="94" marker-end="url(#n1-g)"/>
<rect class="box" x="20" y="96" width="320" height="62" rx="8"/>
<text x="36" y="121" class="bold">C1 컴파일 (level 3)</text>
<text x="36" y="142" class="small muted">호출이 쌓이면 가볍게 컴파일한다</text>
<rect class="pill-a" x="355" y="113" width="90" height="28" rx="14"/>
<text x="400" y="132" text-anchor="middle" class="small bold ta">스택 2줄</text>
<line class="lg" x1="180" y1="158" x2="180" y2="180" marker-end="url(#n1-g)"/>
<rect class="box" x="20" y="182" width="320" height="80" rx="8"/>
<text x="36" y="207" class="bold">C2 컴파일 1차 (level 4)</text>
<text x="36" y="228" class="small muted">예외 경로는 함정만 걸어 두고 컴파일했다가</text>
<text x="36" y="248" class="small muted">null을 만나 버려진다 (made not entrant)</text>
<rect class="pill-a" x="355" y="208" width="90" height="28" rx="14"/>
<text x="400" y="227" text-anchor="middle" class="small bold ta">스택 2줄</text>
<line class="lg" x1="180" y1="262" x2="180" y2="284" marker-end="url(#n1-g)"/>
<text x="192" y="278" class="small muted">인터프리터로 돌아갔다가 재컴파일</text>
<rect class="box-x" x="20" y="286" width="320" height="80" rx="8"/>
<text x="36" y="311" class="bold tx">C2 컴파일 2차 (level 4)</text>
<text x="36" y="332" class="small">이 자리에서 함정을 밟은 기록이 있다</text>
<text x="36" y="352" class="small">그래서 미리 만든 예외 객체를 던진다</text>
<rect class="pill-x" x="355" y="312" width="90" height="28" rx="14"/>
<text x="400" y="331" text-anchor="middle" class="small bold tx">스택 0줄</text>
</svg>
<figcaption>오른쪽은 그 단계에서 잡힌 NPE의 스택 길이다. 마지막 단계는 재현 코드에서 몇천 번째 호출 즈음 시작됐다.</figcaption>
</figure>

C2는 컴파일된 코드에서 아직 터진 적 없는 예외 경로를 제대로 만들지 않는다. 대신 함정(uncommon trap)만 걸어 둔다. 실제로 null이 들어와 함정을 밟으면 컴파일된 코드를 버리고 인터프리터로 돌아간다. 이걸 역최적화(deoptimization)라고 한다. 다시 컴파일할 때는 이 자리에서 함정을 밟았다는 기록이 남아 있다. 이번엔 예외를 그때그때 만드는 대신 JVM이 미리 만들어 둔 NPE 객체를 던지는 코드를 넣는다. 미리 만든 객체라 스택 트레이스도 메시지도 비어 있다.

C1만 쓰게 막으면(`-XX:TieredStopAtLevel=1`) 20만 번 내내 스택이 남았다. 이 최적화는 C2가 한다.

## 왜 이런 최적화를 하나

예외를 만들 때 가장 비싼 부분이 스택 트레이스 채우기다. `Throwable` 생성자가 `fillInStackTrace()`를 부르는데 이 메서드가 현재 스레드의 스택을 거슬러 올라가며 프레임을 하나하나 기록한다. 스택이 깊을수록 오래 걸린다.

<figure>
<svg class="ft" viewBox="0 0 460 290" width="460" role="img" aria-label="보통은 NPE를 던질 때마다 스택과 메시지가 있는 새 객체를 만들지만 C2가 빠르게 던질 때는 세 번의 NPE가 모두 스택과 메시지가 빈 객체 하나를 가리킨다">
<defs>
<marker id="n2-a" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="ma" d="M0,0L8,4L0,8z"/></marker>
<marker id="n2-x" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="mx" d="M0,0L8,4L0,8z"/></marker>
</defs>
<text x="115" y="24" text-anchor="middle" class="bold">보통 던질 때</text>
<text x="345" y="24" text-anchor="middle" class="bold tx">C2가 빠르게 던질 때</text>
<line class="sep" x1="230" y1="8" x2="230" y2="282"/>
<rect class="inner" x="14" y="50" width="70" height="28" rx="14"/><text x="49" y="69" text-anchor="middle" class="mono">NPE #1</text>
<rect class="inner" x="14" y="120" width="70" height="28" rx="14"/><text x="49" y="139" text-anchor="middle" class="mono">NPE #2</text>
<rect class="inner" x="14" y="190" width="70" height="28" rx="14"/><text x="49" y="209" text-anchor="middle" class="mono">NPE #3</text>
<line class="la" x1="84" y1="64" x2="112" y2="64" marker-end="url(#n2-a)"/>
<line class="la" x1="84" y1="134" x2="112" y2="134" marker-end="url(#n2-a)"/>
<line class="la" x1="84" y1="204" x2="112" y2="204" marker-end="url(#n2-a)"/>
<rect class="pill-a" x="114" y="40" width="104" height="48" rx="6"/><text x="166" y="60" text-anchor="middle" class="small bold">새 객체</text><text x="166" y="78" text-anchor="middle" class="small muted">스택·메시지 있음</text>
<rect class="pill-a" x="114" y="110" width="104" height="48" rx="6"/><text x="166" y="130" text-anchor="middle" class="small bold">새 객체</text><text x="166" y="148" text-anchor="middle" class="small muted">스택·메시지 있음</text>
<rect class="pill-a" x="114" y="180" width="104" height="48" rx="6"/><text x="166" y="200" text-anchor="middle" class="small bold">새 객체</text><text x="166" y="218" text-anchor="middle" class="small muted">스택·메시지 있음</text>
<text x="115" y="262" text-anchor="middle" class="small muted">매번 스택 프레임을 다 기록한다</text>
<rect class="inner" x="244" y="50" width="70" height="28" rx="14"/><text x="279" y="69" text-anchor="middle" class="mono">NPE #1</text>
<rect class="inner" x="244" y="120" width="70" height="28" rx="14"/><text x="279" y="139" text-anchor="middle" class="mono">NPE #2</text>
<rect class="inner" x="244" y="190" width="70" height="28" rx="14"/><text x="279" y="209" text-anchor="middle" class="mono">NPE #3</text>
<path class="lx" d="M314,64 C330,64 330,112 340,118" marker-end="url(#n2-x)"/>
<line class="lx" x1="314" y1="134" x2="340" y2="134" marker-end="url(#n2-x)"/>
<path class="lx" d="M314,204 C330,204 330,156 340,150" marker-end="url(#n2-x)"/>
<rect class="box-x" x="342" y="98" width="108" height="72" rx="6"/>
<text x="396" y="120" text-anchor="middle" class="small bold">미리 만든 객체</text>
<text x="396" y="139" text-anchor="middle" class="small tx">스택 0줄</text>
<text x="396" y="157" text-anchor="middle" class="small tx">메시지 null</text>
<text x="345" y="262" text-anchor="middle" class="small muted">세 번 다 같은 객체 (e == e2)</text>
</svg>
<figcaption>재현 코드에서 <code>same instance? true</code>가 나온 이유. 스택을 기록하는 비용이 통째로 빠진다.</figcaption>
</figure>

얼마나 차이 나는지 대충 재 봤다. 호출 깊이 20인 곳에서 NPE를 백만 번 던지고 잡는 루프를 세 번씩 돌렸다. JMH 같은 제대로 된 벤치마크가 아니니 크기만 보면 된다.

| 설정 | 백만 번 | 한 번당 |
| --- | --- | --- |
| 기본 (스택 생략) | 1.6~1.8초 | 약 1.7µs |
| `-XX:-OmitStackTraceInFastThrow` | 6.4~6.8초 | 약 6.6µs |

한 번에 5µs쯤 더 든다. Spring 위에서 도는 요청은 스택이 100단을 넘기는 일이 흔하니 실제로는 더 벌어진다. 예외를 정상 흐름처럼 자주 던지는 코드라면 이 차이가 쌓인다. 이미 터진 적 있는 자리라면 스택을 매번 기록하지 않겠다는 게 JVM의 판단이다.

## 어떤 예외가 해당되나

모든 예외가 이렇게 되지는 않는다. JVM이 바이트코드를 실행하다 스스로 던지는 예외 중에서도 JVM이 미리 만들어 두는 다섯 종류만 해당한다. 그중 네 가지와 비교용 두 가지를 같은 방식으로 30만 번씩 돌려 봤다.

| 코드 | 결과 (JDK 17) |
| --- | --- |
| `i / 0` | 6,649번째부터 `ArithmeticException` 스택 0줄 |
| `arr[5]` (길이 1인 배열) | 5,467번째부터 `ArrayIndexOutOfBoundsException` 스택 0줄 |
| `(Integer) obj` (값은 문자열) | 5,473번째부터 `ClassCastException` 스택 0줄 |
| `nul.length()` | 5,559번째부터 `NullPointerException` 스택 0줄 |
| `Objects.requireNonNull(nul)` | 끝까지 스택 유지 |
| `throw new NullPointerException("명시적")` | 끝까지 스택 유지 |

마지막 두 줄을 보자. 둘 다 NPE지만 코드에서 `new`로 직접 만들어 던지는 예외다. `Objects.requireNonNull`도 안을 열어 보면 `throw new NullPointerException()`이다. 직접 만든 예외는 이 최적화와 상관없이 매번 스택을 채운다. JDK 21에서도 결과는 같았고 사라지는 시점만 조금 달랐다. 표에 없는 나머지 하나는 배열에 맞지 않는 타입을 넣을 때 나는 `ArrayStoreException`이다.

## 운영 로그에서는 이렇게 보인다

재현 코드는 매번 NPE를 던져서 C2가 컴파일되기까지 몇천 건이 쌓였다. 운영 서버는 사정이 다르다. 정상 요청으로 이미 C2 컴파일된 메서드에 어쩌다 null이 들어오는 경우가 많다. 그래서 정상 호출 200만 번으로 먼저 데운 뒤 500만 번을 더 부르면서 일정한 비율로 null을 섞어 봤다.

| null이 들어오는 빈도 | NPE 수 | 스택이 남은 NPE |
| --- | --- | --- |
| 매번 | 500만 | 약 5만 3천 |
| 1,000번에 한 번 | 5,000 | 140~282 |
| 1만 번에 한 번 | 500 | 25 |
| 10만 번에 한 번 | 50 | 4~5 |

가끔 들어오는 잘못된 요청이라면 스택이 남는 건 처음 몇 건뿐이다. 그 뒤로는 한 줄만 남는다. 재기동한 지 몇 달 된 서버라면 그 몇 건이 담긴 로그는 보관 기간이 지나 이미 지워졌을 수 있다.

<figure>
<svg class="ft" viewBox="0 0 460 330" width="460" role="img" aria-label="서버 재기동 뒤 처음 몇 건의 NPE는 전체 스택이 로그에 남고, C2 재컴파일 뒤에는 클래스 이름 한 줄만 남는다. 몇 달 뒤에는 앞쪽 로그가 지워져 알림에는 한 줄만 보인다">
<line class="rail" x1="36" y1="22" x2="36" y2="212"/>
<line class="gap" x1="36" y1="212" x2="36" y2="286"/>
<circle class="dot" cx="36" cy="22" r="6"/>
<text x="56" y="27" class="bold">서버 재기동</text>
<circle class="dot-a" cx="36" cy="64" r="6"/>
<text x="56" y="69" class="bold">처음 몇 건은 스택이 남는다</text>
<rect class="inner" x="56" y="80" width="390" height="48" rx="6"/>
<text x="68" y="99" class="mono">java.lang.NullPointerException: Cannot invoke ...</text>
<text x="94" y="117" class="mono">at FastThrow.memoLength(FastThrow.java:5)</text>
<circle class="dot-x" cx="36" cy="158" r="6"/>
<text x="56" y="163" class="bold tx">C2 재컴파일 뒤로는 한 줄만 남는다</text>
<rect class="inner" x="56" y="174" width="390" height="30" rx="6"/>
<text x="68" y="193" class="mono">java.lang.NullPointerException</text>
<circle class="dot" cx="36" cy="244" r="6"/>
<text x="56" y="249" class="muted">몇 달이 지나면 앞쪽 로그는 보관 기간이 끝나 지워진다</text>
<circle class="dot-x" cx="36" cy="292" r="6"/>
<text x="56" y="297" class="bold">알림에 온 건 클래스 이름 한 줄</text>
<text x="56" y="317" class="small muted">어느 줄에서 났는지 알 길이 없다</text>
</svg>
<figcaption>C2가 다시 컴파일하기 전과 후의 로그. 앞쪽 로그까지 지워지면 원래 스택을 볼 방법이 없다.</figcaption>
</figure>

그래서 스택 없는 NPE를 봤다면 서버가 마지막으로 뜬 뒤 그 NPE가 처음 찍힌 곳을 찾는다. 그 로그가 남아 있으면 같은 자리의 예외가 전체 스택과 함께 찍혀 있다. 재기동 시점은 `ps -o lstart= -p <pid>`로 확인할 수 있다.

## 대응 방법

### 옵션을 꺼서 스택을 다시 살린다

JVM 옵션에 `-XX:-OmitStackTraceInFastThrow`를 넣는다. 끄는 옵션이라 `+`가 아니라 `-`다.

```bash
# 외부 Tomcat: bin/setenv.sh
CATALINA_OPTS="$CATALINA_OPTS -XX:-OmitStackTraceInFastThrow"

# 실행 jar: 옵션은 -jar 앞에 둔다
java -XX:-OmitStackTraceInFastThrow -jar app.jar
```

실행 jar라면 옵션 위치를 조심해야 한다. `-jar app.jar` 뒤에 붙이면 JVM 옵션이 아니라 애플리케이션 인자로 넘어가서 아무 효과가 없다. 컨테이너처럼 실행 명령을 고치기 어려우면 `JAVA_TOOL_OPTIONS` 환경 변수에 넣어도 된다. 적용됐는지는 떠 있는 프로세스에서 확인한다.

```bash
jcmd <pid> VM.flags | tr ' ' '\n' | grep OmitStack
# -XX:-OmitStackTraceInFastThrow
```

끄면 같은 NPE가 날 때마다 전체 스택이 로그에 찍힌다. 초당 수백 번 나는 예외라면 로그 양이 확 늘고 위에서 잰 생성 비용도 매번 든다. 원인을 찾는 동안만 이 옵션을 넣어 두는 것도 방법이다.

### null이 거기까지 오지 않게 막는다

옵션은 원인을 찾는 도구일 뿐이다. 같은 자리에서 NPE가 계속 난다는 것 자체가 고칠 거리다. 웹훅처럼 외부에서 들어오는 요청이라면 값이 빠진 요청이 깊숙한 곳까지 내려가서 터지게 두지 말고 입구에서 검증해 4xx로 돌려준다.

```java
record OrderEvent(@NotNull String orderId, @NotNull String status) {}

@PostMapping("/webhooks/orders")
public ResponseEntity<Void> receive(@RequestBody @Valid OrderEvent event) {
    // 여기까지 왔으면 orderId와 status는 null이 아니다
    return ResponseEntity.ok().build();
}
```

Spring Boot 2.3부터는 `spring-boot-starter-validation` 의존성이 없으면 `@Valid`가 아무 일도 하지 않는다. 그러면 NPE가 그대로 나니 의존성부터 확인한다. 이렇게 하면 값이 빠진 요청은 400으로 끝나고 기본 설정이면 로그에 어떤 필드가 비었는지 WARN으로 남는다. 검증에서 나는 예외는 코드가 직접 만들어 던지는 예외라 위 표에서 본 것처럼 스택도 매번 채워진다.

스택 없는 `NullPointerException`은 로깅이 고장 난 게 아니다. 컴파일된 코드에서 그 자리가 이미 한 번 이상 터졌다는 뜻이다. 원래 스택은 서버가 뜬 뒤 처음 찍힌 몇 건에만 있다.
