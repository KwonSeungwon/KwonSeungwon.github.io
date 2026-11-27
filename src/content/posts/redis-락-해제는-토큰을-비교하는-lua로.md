---
title: "Redis 락을 DEL로 풀면 남의 락을 지울 수 있다"
description: "SET NX로 잡은 Redis 락을 그냥 DEL로 풀면 만료 뒤 다른 작업자가 잡은 락까지 지운다. 토큰을 비교하는 Lua 스크립트로 해제와 연장을 묶은 이야기."
pubDate: 2026-11-28
category: "Database"
tags: ["Redis", "분산 락", "Lua", "동시성"]
draft: false
---

검색 인덱스를 처음부터 다시 만드는 재색인 작업이 있었다. 서버가 여러 대라 같은 작업이 두 군데서 동시에 돌면 안 돼서 Redis 락을 붙이기로 했다. 처음 생각은 단순했다. `SET NX`로 잡고 끝나면 `DEL`로 푼다. 예전에 Redis 명령어를 정리할 때도 분산 락은 이렇게 쓴다고 적어 뒀었다.

그런데 리뷰를 하다 보니 이 방식에 구멍이 있었다. 락이 만료된 뒤에 `DEL`을 하면 내 락이 아니라 **다른 사람이 새로 잡은 락**을 지울 수 있다. 이 글은 그 구멍이 어떻게 생기는지, 왜 Lua 스크립트로 막아야 하는지를 그림으로 정리한 것이다.

## 기본: SET NX PX

Redis로 락을 잡는 기본형은 이렇다.

```bash
SET lock:reindex <값> NX PX 30000
```

- `NX`: 키가 없을 때만 저장한다. 누가 이미 잡았으면 `nil`이 돌아온다.
- `PX 30000`: 30초 뒤에 키가 저절로 사라진다. 락을 쥔 서버가 죽어도 락이 영원히 남지 않게 하는 장치다.

예전엔 `<값>` 자리에 `"1"`을 넣었다. 키가 있느냐 없느냐만 보면 되니까 값은 아무래도 상관없다고 생각했다. 문제는 여기서 시작된다.

## 만료된 뒤에 DEL하면 생기는 일

TTL을 30초로 잡았는데 작업이 30초를 넘기면 어떻게 될까. GC가 길게 돌았을 수도 있고 쿼리가 평소보다 느렸을 수도 있다. 그림으로 보면 이렇다.

<figure>
<svg class="rl" viewBox="0 0 460 450" width="460" role="img" aria-label="작업자 A가 잡은 락이 만료된 뒤 B가 락을 잡고, A가 작업을 끝내며 DEL을 보내 B의 락을 지우는 순서도">
<style>
.rl{--warn:#a3620a;--warn-soft:#fbf1df;--bad:#c62828;--bad-soft:#fdecec;font-family:var(--font-sans);margin-inline:auto}
:root[data-theme='dark'] .rl{--warn:#e0a24a;--warn-soft:#2a2112;--bad:#ff7a7a;--bad-soft:#2e1617}
@media (prefers-color-scheme: dark){:root:not([data-theme='light']) .rl{--warn:#e0a24a;--warn-soft:#2a2112;--bad:#ff7a7a;--bad-soft:#2e1617}}
.rl text{font-size:13px;fill:var(--fg)}
.rl .mono{font-family:var(--font-mono);font-size:12px}
.rl .small{font-size:12px}
.rl .muted{fill:var(--fg-muted)}
.rl .ta{fill:var(--accent)}
.rl .tb{fill:var(--warn)}
.rl .tx{fill:var(--bad)}
.rl .bold{font-weight:650}
.rl .head{fill:var(--bg-subtle);stroke:var(--border)}
.rl .life{stroke:var(--border);stroke-dasharray:4 4}
.rl .la{stroke:var(--accent);stroke-width:1.5}
.rl .lb{stroke:var(--warn);stroke-width:1.5}
.rl .lx{stroke:var(--bad);stroke-width:1.5}
.rl .lg{stroke:var(--fg-muted);stroke-width:1.2}
.rl .dash{stroke-dasharray:5 4}
.rl .ma{fill:var(--accent)}
.rl .mb{fill:var(--warn)}
.rl .mx{fill:var(--bad)}
.rl .mg{fill:var(--fg-muted)}
.rl .bar-a{fill:var(--accent-soft);stroke:var(--accent)}
.rl .bar-b{fill:var(--warn-soft);stroke:var(--warn)}
.rl .pill-a{fill:var(--accent-soft);stroke:var(--accent)}
.rl .pill-b{fill:var(--warn-soft);stroke:var(--warn)}
.rl .pill-x{fill:var(--bad-soft);stroke:var(--bad)}
.rl .pill-off{fill:var(--bg);stroke:var(--fg-faint);stroke-dasharray:4 3}
.rl .bgmask{fill:var(--bg)}
.rl .band{fill:var(--mark)}
.rl .box{fill:none;stroke:var(--border)}
.rl .inner{fill:var(--bg);stroke:var(--border)}
</style>
<defs>
<marker id="f1-a" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="ma" d="M0,0L8,4L0,8z"/></marker>
<marker id="f1-b" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="mb" d="M0,0L8,4L0,8z"/></marker>
<marker id="f1-x" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="mx" d="M0,0L8,4L0,8z"/></marker>
<marker id="f1-g" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="mg" d="M0,0L8,4L0,8z"/></marker>
</defs>
<rect class="head" x="20" y="10" width="100" height="30" rx="6"/><text x="70" y="30" text-anchor="middle" class="bold">작업자 A</text>
<rect class="head" x="180" y="10" width="100" height="30" rx="6"/><text x="230" y="30" text-anchor="middle" class="bold">Redis</text>
<rect class="head" x="340" y="10" width="100" height="30" rx="6"/><text x="390" y="30" text-anchor="middle" class="bold">작업자 B</text>
<line class="life" x1="70" y1="40" x2="70" y2="395"/>
<line class="life" x1="230" y1="40" x2="230" y2="395"/>
<line class="life" x1="390" y1="40" x2="390" y2="395"/>
<rect class="bar-a" x="65" y="100" width="10" height="245"/>
<rect class="bar-b" x="385" y="280" width="10" height="115"/>
<line class="la" x1="75" y1="75" x2="226" y2="75" marker-end="url(#f1-a)"/>
<text x="150" y="68" text-anchor="middle" class="mono ta">SET NX  A-7f3c</text>
<line class="lg dash" x1="226" y1="100" x2="76" y2="100" marker-end="url(#f1-g)"/>
<text x="150" y="95" text-anchor="middle" class="mono muted">OK</text>
<rect class="pill-a" x="180" y="117" width="100" height="22" rx="11"/>
<text x="230" y="132" text-anchor="middle" class="mono ta">A-7f3c · 30s</text>
<text x="84" y="176" class="muted">작업이 길어진다</text>
<text x="84" y="193" class="muted small">(GC, 느린 쿼리…)</text>
<rect class="pill-off" x="168" y="204" width="124" height="22" rx="11"/>
<text x="230" y="219" text-anchor="middle" class="muted">만료 · 키 사라짐</text>
<line class="lb" x1="385" y1="255" x2="234" y2="255" marker-end="url(#f1-b)"/>
<text x="310" y="248" text-anchor="middle" class="mono tb">SET NX  B-91d2</text>
<line class="lg dash" x1="234" y1="280" x2="384" y2="280" marker-end="url(#f1-g)"/>
<text x="310" y="275" text-anchor="middle" class="mono muted">OK</text>
<rect class="pill-b" x="180" y="297" width="100" height="22" rx="11"/>
<text x="230" y="312" text-anchor="middle" class="mono tb">B-91d2 · 30s</text>
<line class="lx" x1="75" y1="345" x2="226" y2="345" marker-end="url(#f1-x)"/>
<text x="150" y="338" text-anchor="middle" class="tx"><tspan class="mono">DEL</tspan> (작업 끝)</text>
<rect class="pill-x" x="150" y="362" width="160" height="22" rx="11"/>
<text x="230" y="377" text-anchor="middle" class="tx bold">B의 락이 지워졌다</text>
<text x="230" y="420" text-anchor="middle" class="muted">락 자리가 비었으니 C도 바로 잡는다</text>
<text x="230" y="440" text-anchor="middle" class="tx bold">B와 C가 같은 작업을 동시에 돈다</text>
</svg>
<figcaption>A는 자기 락을 푼다고 생각했지만 그 키는 이미 B의 것이었다.</figcaption>
</figure>

A 입장에서는 억울하다. 자기가 잡은 락을 자기가 풀었을 뿐이다. 하지만 Redis는 키 이름만 보고 지운다. 그 키에 누가 값을 넣었는지는 모른다. 결국 락을 붙인 이유였던 "동시에 두 군데서 돌지 않게"가 깨진다.

로컬에서 직접 재현해 봤다. TTL을 1초로 줄여서 만료를 일부러 냈다.

```text
A 획득          : SET lock:reindex A-7f3c NX PX 1000  → OK
B 획득 시도     : SET lock:reindex B-91d2 NX PX 1000  → (nil)
1.2초 뒤 B 획득 : SET lock:reindex B-91d2 NX PX 5000  → OK
A가 끝나고 DEL  : DEL lock:reindex                    → 1
현재 락 값      : GET lock:reindex                    → (nil)
C 획득          : SET lock:reindex C-0a55 NX PX 5000  → OK
```

B가 쥐고 있어야 할 락을 A가 지웠고 C가 아무 저항 없이 들어왔다.

## 값에 토큰을 넣고 비교하면 될까

해결책 자체는 금방 떠오른다. 락 값에 `"1"` 대신 나만 아는 토큰(UUID 같은 것)을 넣는다. 풀 때는 값이 내 토큰인지 확인하고 맞을 때만 지운다.

처음엔 이걸 애플리케이션 코드로 짰다. `GET`으로 값을 읽고 내 토큰이면 `DEL`을 보낸다. 그런데 이것도 안전하지 않다. `GET`과 `DEL`은 별개의 명령이라 Redis까지 두 번 왕복한다. 그 사이에 무슨 일이든 일어날 수 있다.

<figure>
<svg class="rl" viewBox="0 0 460 300" width="460" role="img" aria-label="A가 GET으로 자기 토큰을 확인한 직후 락이 만료되고 B가 잡은 뒤, A의 DEL이 B의 락을 지우는 순서도">
<defs>
<marker id="f2-a" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="ma" d="M0,0L8,4L0,8z"/></marker>
<marker id="f2-b" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="mb" d="M0,0L8,4L0,8z"/></marker>
<marker id="f2-x" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="mx" d="M0,0L8,4L0,8z"/></marker>
<marker id="f2-g" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="mg" d="M0,0L8,4L0,8z"/></marker>
</defs>
<rect class="band" x="10" y="116" width="440" height="106" rx="6" opacity="0.7"/>
<rect class="head" x="20" y="10" width="100" height="30" rx="6"/><text x="70" y="30" text-anchor="middle" class="bold">작업자 A</text>
<rect class="head" x="180" y="10" width="100" height="30" rx="6"/><text x="230" y="30" text-anchor="middle" class="bold">Redis</text>
<rect class="head" x="340" y="10" width="100" height="30" rx="6"/><text x="390" y="30" text-anchor="middle" class="bold">작업자 B</text>
<line class="life" x1="70" y1="40" x2="70" y2="290"/>
<line class="life" x1="230" y1="40" x2="230" y2="290"/>
<line class="life" x1="390" y1="40" x2="390" y2="290"/>
<line class="la" x1="70" y1="75" x2="226" y2="75" marker-end="url(#f2-a)"/>
<text x="150" y="68" text-anchor="middle" class="mono ta">GET lock</text>
<line class="lg dash" x1="226" y1="100" x2="71" y2="100" marker-end="url(#f2-g)"/>
<text x="150" y="95" text-anchor="middle" class="muted"><tspan class="mono">"A-7f3c"</tspan> 내 거네</text>
<text x="84" y="134" class="muted small">확인과 삭제 사이의 틈</text>
<rect class="pill-off" x="180" y="145" width="100" height="22" rx="11"/>
<text x="230" y="160" text-anchor="middle" class="muted">TTL 만료</text>
<line class="lb" x1="390" y1="187" x2="234" y2="187" marker-end="url(#f2-b)"/>
<text x="310" y="180" text-anchor="middle" class="mono tb">SET NX  B-91d2</text>
<line class="lg dash" x1="234" y1="210" x2="389" y2="210" marker-end="url(#f2-g)"/>
<text x="310" y="205" text-anchor="middle" class="mono muted">OK</text>
<line class="lx" x1="70" y1="245" x2="226" y2="245" marker-end="url(#f2-x)"/>
<text x="150" y="238" text-anchor="middle" class="tx"><tspan class="mono">DEL</tspan> (확인했으니까)</text>
<rect class="pill-x" x="165" y="259" width="130" height="22" rx="11"/>
<text x="230" y="274" text-anchor="middle" class="tx bold">B의 락 삭제</text>
</svg>
<figcaption>확인과 삭제를 따로 보내면 그 사이 구간에 다른 명령이 끼어든다.</figcaption>
</figure>

틈이 몇 밀리초밖에 안 되니 실제로는 거의 안 일어날 것 같다. 그런데 락은 원래 "거의 안 일어나는 일"을 막으려고 쓰는 물건이다. 확률이 낮다고 넘어가면 락을 붙인 의미가 없다.

## Lua로 묶으면 끼어들 틈이 없다

필요한 건 "읽고 비교하고 지우기"를 한 번에 하는 것이다. Redis에서는 Lua 스크립트가 그 역할을 한다. (Redis 8.4부터는 해제만큼은 `DELEX lock:reindex IFEQ A-7f3c` 한 줄로도 된다. 이 글은 내가 쓰던 7.x 기준이다.)

```lua
-- unlock.lua: 값이 내 토큰일 때만 지운다
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
```

Redis는 명령을 한 줄로 세워 하나씩 처리한다. `EVAL`로 보낸 스크립트도 그 줄의 명령 하나로 취급된다. 스크립트가 도는 동안 다른 클라이언트의 명령은 기다린다. 그래서 스크립트 안의 `GET`과 `DEL` 사이에는 아무것도 끼어들 수 없다.

<figure>
<svg class="rl" viewBox="0 0 460 320" width="460" role="img" aria-label="Redis 명령 처리 순서. B의 SET, A의 EVAL 스크립트(GET, 비교, 0 반환), C의 SET이 차례로 처리되고 EVAL 내부 단계 사이에는 다른 명령이 들어오지 않는다">
<defs>
<marker id="f3-g" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path class="mg" d="M0,0L8,4L0,8z"/></marker>
</defs>
<text x="245" y="24" text-anchor="middle" class="muted">Redis는 명령을 한 줄로 세워 하나씩 처리한다</text>
<line class="lg" x1="30" y1="40" x2="30" y2="286" marker-end="url(#f3-g)"/>
<text x="30" y="306" text-anchor="middle" class="muted small">시간</text>
<rect class="pill-b" x="50" y="40" width="390" height="34" rx="6"/>
<text x="62" y="62" class="tb bold">B</text>
<text x="82" y="62" class="mono">SET lock B-91d2 NX PX 30000</text>
<text x="428" y="62" text-anchor="end" class="mono muted">OK</text>
<rect class="pill-a" x="50" y="88" width="390" height="150" rx="6"/>
<text x="62" y="110" class="ta bold">A</text>
<text x="82" y="110" class="mono">EVAL &lt;unlock&gt; 1 lock A-7f3c</text>
<rect class="inner" x="72" y="122" width="348" height="30" rx="4"/>
<text x="84" y="142" class="mono">GET lock</text>
<text x="408" y="142" text-anchor="end" class="mono muted">→ "B-91d2"</text>
<rect class="inner" x="72" y="160" width="348" height="30" rx="4"/>
<text x="84" y="180" class="mono">"B-91d2" == "A-7f3c" ?</text>
<text x="408" y="180" text-anchor="end" class="muted">→ 다르다</text>
<rect class="inner" x="72" y="198" width="348" height="30" rx="4"/>
<text x="84" y="218">지우지 않고 0을 돌려준다</text>
<text x="408" y="218" text-anchor="end" class="mono muted">→ 0</text>
<rect class="box" x="50" y="252" width="390" height="34" rx="6"/>
<text x="62" y="274" class="muted bold">C</text>
<text x="82" y="274" class="mono">SET lock C-0a55 NX PX 30000</text>
<text x="428" y="274" text-anchor="end" class="mono muted">nil</text>
</svg>
<figcaption>A의 EVAL 상자 안 세 단계는 한 덩어리로 실행된다. C는 그다음 차례이고 B가 쥐고 있으니 실패한다.</figcaption>
</figure>

같은 시나리오를 Lua로 다시 돌려 봤다. 이번엔 B가 락을 쥐고 있는 상태에서 A가 풀려고 한다. `$UNLOCK`에는 위 스크립트 본문을 넣어 뒀다.

```text
A가 Lua로 해제 : EVAL "$UNLOCK" 1 lock:reindex A-7f3c → 0
현재 락 값     : GET lock:reindex                       → "B-91d2"
B가 Lua로 해제 : EVAL "$UNLOCK" 1 lock:reindex B-91d2 → 1
현재 락 값     : GET lock:reindex                       → (nil)
```

A의 해제는 0으로 거절되고 B의 락은 그대로 남는다. 주인인 B가 풀 때만 지워진다.

Spring에서 쓴다면 대략 이런 모양이 된다. 획득할 때 만든 토큰을 들고 있다가 해제할 때 그대로 넘긴다.

```java
private static final DefaultRedisScript<Long> UNLOCK =
        new DefaultRedisScript<>(UNLOCK_LUA, Long.class);

public String tryLock(String key, Duration ttl) {
    String token = UUID.randomUUID().toString();
    Boolean ok = redis.opsForValue().setIfAbsent(key, token, ttl);
    return Boolean.TRUE.equals(ok) ? token : null;   // 토큰이 곧 소유권
}

public boolean unlock(String key, String token) {
    return Long.valueOf(1L).equals(redis.execute(UNLOCK, List.of(key), token));
}
```

## 연장도 같은 이유로 Lua가 필요하다

재색인처럼 몇 분씩 걸리는 작업은 TTL을 넉넉히 잡기가 애매하다. 너무 길면 서버가 죽었을 때 락이 오래 남고 너무 짧으면 위에서 본 만료 문제가 생긴다. 그래서 TTL은 짧게 두고 작업하는 동안 주기적으로 늘려 주는 방식을 많이 쓴다.

이때 `PEXPIRE`를 그냥 보내면 해제 때와 똑같은 일이 생긴다. 내 락이 이미 만료돼서 B가 잡았다면 나는 B의 락 수명을 늘려 주게 된다. 그래서 연장도 토큰을 비교하는 스크립트로 한다.

```lua
-- extend.lua: 값이 내 토큰일 때만 TTL을 늘린다
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return 0
```

연장 스크립트가 0을 돌려주면 **락을 이미 잃었다**는 뜻이다. 이때는 작업을 계속하지 말고 멈춰야 한다.

<figure>
<svg class="rl" viewBox="0 0 460 268" width="460" role="img" aria-label="정상인 경우 10초마다 연장해 작업이 끝날 때까지 락을 유지한다. 멈춘 경우 연장을 못 해 40초에 만료되고 B가 락을 잡으며, A가 깨어나 연장을 시도하면 0이 돌아와 작업을 멈춘다">
<text x="10" y="86" class="bold">정상</text>
<rect class="bar-a" x="80" y="72" width="261" height="18" rx="3"/>
<circle cx="138" cy="72" r="4" class="ma"/><text x="138" y="62" text-anchor="middle" class="ta small">연장</text>
<circle cx="196" cy="72" r="4" class="ma"/><text x="196" y="62" text-anchor="middle" class="ta small">연장</text>
<circle cx="254" cy="72" r="4" class="ma"/><text x="254" y="62" text-anchor="middle" class="ta small">연장</text>
<circle cx="312" cy="72" r="4" class="ma"/><text x="312" y="62" text-anchor="middle" class="ta small">연장</text>
<line x1="341" y1="66" x2="341" y2="96" class="lg"/><text x="345" y="62" class="small bold">해제</text>
<line x1="254" y1="92" x2="254" y2="100" class="lg dash"/>
<text x="254" y="112" text-anchor="middle" class="muted small">연장이 없었다면 30초에 여기서 만료</text>
<text x="10" y="162" class="bold">멈춘 경우</text>
<rect class="bar-a" x="80" y="150" width="70" height="16" rx="3"/>
<rect class="pill-off" x="150" y="150" width="191" height="16" rx="3"/>
<text x="245" y="162" text-anchor="middle" class="muted small">GC로 멈춤</text>
<circle cx="138" cy="150" r="4" class="ma"/><text x="138" y="142" text-anchor="middle" class="ta small">연장</text>
<circle cx="341" cy="158" r="5" class="mx"/><text x="350" y="162" class="tx small bold">연장 → 0</text>
<text x="10" y="190" class="muted small">락 주인</text>
<rect x="80" y="182" width="232" height="8" rx="2" class="ma"/>
<rect x="312" y="182" width="116" height="8" rx="2" class="mb"/>
<text x="196" y="204" text-anchor="middle" class="ta small">A</text>
<text x="370" y="204" text-anchor="middle" class="tb small">B (40초에 A 락 만료 후 획득)</text>
<text x="254" y="228" text-anchor="middle" class="muted small">깨어난 A는 연장 결과 0을 보고 작업을 멈춘다</text>
<line x1="80" y1="242" x2="428" y2="242" class="lg"/>
<text x="80" y="258" text-anchor="middle" class="muted small">0s</text>
<text x="138" y="258" text-anchor="middle" class="muted small">10s</text>
<text x="196" y="258" text-anchor="middle" class="muted small">20s</text>
<text x="254" y="258" text-anchor="middle" class="muted small">30s</text>
<text x="312" y="258" text-anchor="middle" class="muted small">40s</text>
<text x="370" y="258" text-anchor="middle" class="muted small">50s</text>
<text x="428" y="258" text-anchor="middle" class="muted small">60s</text>
</svg>
<figcaption>TTL 30초, 10초마다 연장. 연장 결과 0은 "락을 잃었다"는 뜻이다.</figcaption>
</figure>

Redisson을 써 봤다면 익숙한 그림일 거다. `leaseTime` 없이 `lock()`을 부르면 watchdog이 기본 30초 TTL을 10초마다 늘려 주고 해제할 때도 Lua로 "내가 잡은 락인지"를 확인한다. 다만 연장에 실패했다고 내 업무 코드를 멈춰 주지는 않는다. 그 판단은 직접 해야 한다. 라이브러리 없이 구현한다면 이 두 스크립트가 최소한의 뼈대다.

## 삽질: Mock으로는 아무것도 검증되지 않는다

스크립트를 짜고 나서 단위 테스트를 붙이려다 막혔다. Redis 클라이언트를 Mock으로 바꾸면 `execute()`가 1을 돌려준다고 내가 정해 주는 셈이다. Lua에 오타가 있어도 비교 조건을 거꾸로 써도 테스트는 초록불이다. 이번 변경에서 검증해야 할 건 Redis가 스크립트를 어떻게 실행하느냐였는데 Mock은 바로 그 부분을 지워 버린다.

그래서 실제 Redis를 띄워서 통합 테스트 네 개를 만들었다.

1. 락이 비어 있으면 획득되고 이미 있으면 실패한다
2. 내 토큰으로는 연장되고 남의 토큰으로는 0이 나온다
3. 내 토큰으로는 해제되고 남의 토큰으로는 안 지워진다
4. 만료 뒤 다른 쪽이 잡은 락을 옛 주인이 풀거나 늘리지 못한다

여기서 하나 더 걸렸다. 테스트용 임베디드 Redis 라이브러리가 품고 있는 `redis-server` 바이너리가 x86용이라 Apple Silicon 맥에서 아예 뜨지 않았다. 결국 로컬에서는 PATH에 있는 `redis-server`를 쓰도록 바꿨다. Docker를 쓸 수 있는 환경이면 Testcontainers로 띄우는 편이 더 깔끔하다.

## 이걸로 다 해결된 건 아니다

토큰 비교는 남의 락을 건드리지 않게 해 줄 뿐이다. A가 GC로 40초 멈췄다가 깨어나서 연장을 확인하기 전에 하던 쓰기를 마저 해 버리면 그건 못 막는다. 그 순간엔 B도 같은 작업을 하고 있다.

이것까지 막으려면 락을 잡을 때마다 늘어나는 번호(펜싱 토큰)를 받고 데이터를 쓰는 쪽에서 "이 번호보다 오래된 요청은 거절"하는 장치가 필요하다. Martin Kleppmann이 Redlock을 비판한 글 「How to do distributed locking」에 이 이야기가 잘 정리돼 있다. 내 경우엔 재색인 작업이 같은 인덱스를 두 번 만들어도 결과가 같아서 거기까지는 가지 않았다. 대신 연장이 0을 돌려주면 바로 작업을 멈추게만 했다.

세 동작을 나란히 놓으면 이렇다.

| 동작 | 그냥 명령으로 하면 | 토큰 비교 Lua로 하면 |
| --- | --- | --- |
| 해제 | 만료 뒤 남의 락을 지운다 | 내 락일 때만 지운다 |
| 연장 | 만료 뒤 남의 락 수명을 늘린다 | 내 락일 때만 늘리고 0이면 락을 잃은 것 |
| 획득 | `SET NX PX`로 충분 | (같음) |

`SET NX`로 잡고 `DEL`로 푸는 코드는 평소엔 아무 문제 없이 돌아간다. 작업이 TTL을 넘기는 날에만 터지고 그날은 보통 서버가 이미 느린 날이라 원인을 찾기도 어렵다. 락 값에 토큰을 넣고 해제와 연장을 Lua로 묶는 데는 스크립트 두 개면 충분하다.
