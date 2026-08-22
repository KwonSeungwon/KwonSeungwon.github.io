---
title: "이 블로그의 마크다운 스타일 가이드"
description: "제목, 코드 블록, 표, 인용 등 본문에서 쓰는 모든 요소가 어떻게 보이는지 확인하는 페이지."
pubDate: 2026-08-21
category: "블로그"
tags: ["마크다운", "타이포그래피", "디자인"]
---

디자인이 깨지지 않았는지 확인하려면 모든 요소가 한 페이지에 있어야 한다. 이 글이 그 역할을 한다.

## 제목 계층

본문에서는 `h2`와 `h3`만 쓴다. `h4` 이하로 내려가야 한다면 글을 나눠야 한다는 신호다.

### h3는 이렇게 보인다

문단 사이 간격, 행간 1.85, 본문 폭 44rem. 한글은 `word-break: keep-all` 로 어절 단위로 줄바꿈되기 때문에 문장이 어색하게 끊기지 않는다. 반면 `overflow-wrap: break-word` 덕분에 `ThisIsAVeryLongIdentifierThatWouldOtherwiseOverflowTheContainer` 같은 긴 식별자는 안전하게 줄바꿈된다.

## 코드

인라인 코드는 `SELECT * FROM users` 처럼 보인다. 블록은 언어별 하이라이팅이 붙고, 라이트/다크 테마가 각각 적용된다.

```kotlin
@Service
class OrderService(
    private val orderRepository: OrderRepository,
    private val paymentClient: PaymentClient,
) {
    @Transactional
    fun place(command: PlaceOrderCommand): OrderId {
        val order = Order.from(command)
        orderRepository.save(order)
        paymentClient.authorize(order.id, order.amount)
        return order.id
    }
}
```

```sql
EXPLAIN ANALYZE
SELECT u.id, count(o.id) AS order_count
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
WHERE u.created_at >= now() - interval '30 days'
GROUP BY u.id
ORDER BY order_count DESC
LIMIT 20;
```

## 목록

순서 없는 목록:

- 첫 번째 항목
- 두 번째 항목
  - 중첩된 항목
- 세 번째 항목

순서 있는 목록:

1. 요청을 받는다
2. 검증한다
3. 저장한다

## 인용

> 조기 최적화는 만악의 근원이다. 다만 "조기"가 언제까지인지는 아무도 말해주지 않는다.

## 표

| 격리 수준 | Dirty Read | Non-repeatable Read | Phantom Read |
|---|---|---|---|
| READ UNCOMMITTED | 가능 | 가능 | 가능 |
| READ COMMITTED | 불가 | 가능 | 가능 |
| REPEATABLE READ | 불가 | 불가 | 가능 |
| SERIALIZABLE | 불가 | 불가 | 불가 |

## 구분선과 강조

---

**굵게**, *기울임*, ~~취소선~~, 그리고 [링크](https://astro.build)까지.
