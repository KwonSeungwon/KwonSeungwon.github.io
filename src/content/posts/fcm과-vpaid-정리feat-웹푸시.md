---
title: "FCM과 VPAID 정리(Feat. 웹푸시)"
description: "최근에 업무하면서 FCM이랑 VPAID를 같이 다루게 될 일이 있었는데, 생각해보니 이 두개를 제대로 정리해본적이 없었던 것 같다. FCM은 모바일 개발하면서 자주 접하긴 했지만 막상 설명하라고 하…"
pubDate: 2026-02-27
category: "JavaScript"
tags: ["adtech", "FCM", "firebase", "VPAID", "동영상광고", "푸시알림"]
tistoryId: "92"
originalUrl: "https://www-swpro-com.tistory.com/92"
---

최근에 업무하면서 FCM이랑 VPAID를 같이 다루게 될 일이 있었는데, 생각해보니 이 두개를 제대로 정리해본적이 없었던 것 같다. FCM은 모바일 개발하면서 자주 접하긴 했지만 막상 설명하라고 하면 좀 애매했고, VPAID는 광고쪽 작업하면서 처음 들어봤는데 처음엔 뭔소린지 감이 안왔다.

그래서 이번에 한번 정리해보려고 한다. 완전 깊게 파고드는건 아니고 각각 뭐하는건지, 어떻게 동작하는건지 정도만 간략하게 정리할 예정이다.

## FCM이 뭔데?

FCM은 <strong>Firebase Cloud Messaging</strong>의 약자다. 구글에서 제공하는 무료 푸시알림 서비스인데, 쉽게 말하면 서버에서 사용자 모바일기기로 메시지를 보내주는 기술이다. 쿠팡이나 배민에서 "오늘의 특가! 50% 할인" 같은 알림이 폰에 뜨는걸 본적 있을텐데, 이런 푸시알림 뒤에서 동작하는게 FCM이다.

안드로이드, iOS, 웹까지 전부 지원하기때문에 사실상 모바일 푸시의 표준이라고 봐도 될 것 같다. (예전에는 GCM이라는걸 썼었는데 지금은 FCM으로 통합됐다)

## FCM 동작 방식

FCM의 동작방식은 크게 세 단계로 나뉘는데, 처음 봤을때 왜 이렇게 번거롭게 하지? 싶었는데 이유를 알고나니 납득이 됐다.

1. 앱이 설치되면 FCM 서버로부터 고유한 <strong>토큰(Token)</strong>을 발급받는다. 이 토큰이 기기를 식별하는 역할을 한다.
2. 서버(백엔드)에서 FCM 서버로 "이 토큰한테 이 메시지 보내줘"라고 요청한다.
3. FCM 서버가 해당 토큰에 매칭되는 기기를 찾아서 푸시알림을 전달한다.

```text
앱 설치 → FCM 토큰 발급 → 서버에 토큰 저장
서버에서 메시지 전송 요청 → FCM 서버 → 사용자 기기에 푸시알림 도착
```

처음에 "왜 서버가 직접 기기로 안보내고 FCM을 거치지?" 싶었는데, 모바일 기기는 IP가 계속 바뀌고 배터리 최적화때문에 네트워크 연결이 끊기기도 해서 직접 보내는게 현실적으로 어렵다고 한다. FCM이 이런 불안정한 환경을 대신 관리해주는건데, 택배회사 같은 역할이라고 보면 될 것 같다.

## FCM 간단 예시

Node.js 기준으로 Firebase Admin SDK를 이용해서 메시지를 보내는 코드를 간단하게 보면 다음과 같다.

```javascript
const admin = require('firebase-admin');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
  });

  // 특정 기기에 푸시알림 보내기
  const message = {
    notification: {
        title: '주문 완료',
            body: '주문하신 상품이 결제되었습니다.'
              },
                token: 'USER_DEVICE_FCM_TOKEN'  // 대상 기기의 FCM 토큰
                };

                admin.messaging().send(message)
                  .then((response) => {
                      console.log('전송 성공:', response);
                        })
                          .catch((error) => {
                              console.log('전송 실패:', error);
                                });
```

token 부분에 대상 기기의 FCM 토큰을 넣으면 해당 기기로 푸시알림이 간다. 꽤 심플한 구조인데, 실무에서는 여기에 추가적으로 토픽(Topic) 기능을 많이 쓴다.

```javascript
// 토픽 기반 메시지 전송
const topicMessage = {
  notification: {
      title: '주간 할인 이벤트',
          body: '이번 주 인기 상품 30% 할인 중!'
            },
              topic: 'promotions'  // 이 토픽을 구독한 모든 사용자에게 전송
              };

              admin.messaging().send(topicMessage);
```

토픽을 쓰면 수만개의 토큰을 일일이 관리할 필요없이 구독 기반으로 전송할 수 있어서 편하다. 실무에서는 개인화된 알림(주문확인 등)은 토큰방식으로, 전체 공지나 이벤트알림은 토픽방식으로 보내는 경우가 많았다.

## VPAID는 또 뭔데?

VPAID는 <strong>Video Player-Ad Interface Definition</strong>의 약자다. 이름 그대로 비디오 플레이어와 광고(Ad) 사이의 인터페이스를 정의한 표준 규격인데, IAB(Interactive Advertising Bureau)에서 만든거다.

유튜브나 네이버TV에서 영상보기 전에 나오는 광고를 본적 있을텐데, 프리롤(Pre-roll) 광고가 재생되고, 5초 후에 "광고 건너뛰기" 버튼이 나오고, 클릭하면 랜딩페이지로 이동하는 그 일련의 동작들. 이런 상호작용을 가능하게 해주는게 VPAID다.

왜 이런 표준이 필요했냐면, 광고주 입장에서는 자기 광고가 어떤 플레이어에서든 동일하게 동작하길 원하고, 퍼블리셔(영상을 보여주는 사이트) 입장에서는 아무 광고나 받아서 틀 수 있어야 하기때문이다. 이 표준이 없으면 플레이어마다 광고 연동을 따로 만들어야 하는데 그건 현실적으로 불가능하다.

## VPAID 동작 방식

VPAID의 동작은 플레이어와 광고 유닛(Ad Unit) 사이의 대화라고 생각하면 이해하기 쉬웠다. 플레이어가 광고 유닛을 로드하면, 광고 유닛은 VPAID에서 정의한 메서드와 이벤트를 통해 플레이어와 소통한다.

```text
플레이어                    VPAID 광고 유닛
  │                              │
    │── initAd() ──────────────▶│  (광고 초기화)
      │◀── AdLoaded ──────────────│  (로드 완료)
        │── startAd() ─────────────▶│  (광고 시작)
          │◀── AdStarted ─────────────│  (시작됨)
            │◀── AdImpression ──────────│  (노출)
              │         ...재생 중...          │
                │◀── AdVideoComplete ───────│  (영상 완료)
                  │◀── AdStopped ──────────────│  (광고 종료)
                    │                              │
```

핵심 메서드 몇 개만 알면 전체 흐름이 보이는데, <strong>initAd()</strong>로 초기화하고, <strong>startAd()</strong>로 재생 시작하고, <strong>stopAd()</strong>로 종료한다. 그 사이에 광고 유닛이 AdStarted, AdImpression 같은 이벤트를 쏘면 플레이어가 그에 맞는 동작을 하는 구조다.

## VPAID 간단 예시

VPAID 광고 유닛은 보통 JavaScript로 작성되는데, 기본 골격을 간략화하면 아래와 같다.

```javascript
var VpaidAdUnit = function() {
  this.adDuration = 15;  // 15초짜리 광고
    this.adRemainingTime = 15;
    };

    // 광고 초기화
    VpaidAdUnit.prototype.initAd = function(width, height, viewMode,
        desiredBitrate, creativeData, environmentVars) {
          this.slot = environmentVars.slot;
            this.videoSlot = environmentVars.videoSlot;
              this.slot.innerHTML = '<div class="ad-container">광고 로딩 중...</div>';
                this.callEvent('AdLoaded');
                };

                // 광고 시작
                VpaidAdUnit.prototype.startAd = function() {
                  this.videoSlot.src = 'https://example.com/ad-video.mp4';
                    this.videoSlot.play();
                      this.callEvent('AdStarted');
                        this.callEvent('AdImpression');
                        };

                        // 광고 중지
                        VpaidAdUnit.prototype.stopAd = function() {
                          this.videoSlot.pause();
                            this.callEvent('AdStopped');
                            };

                            // VPAID 표준에서 요구하는 진입점
                            var getVPAIDAd = function() {
                              return new VpaidAdUnit();
                              };
```

위 코드에서 getVPAIDAd() 함수가 VPAID 표준의 진입점이다. 플레이어는 이 함수를 호출해서 광고 유닛 객체를 받고, initAd(), startAd(), stopAd() 같은 메서드를 순서대로 호출하는 방식이다. AdImpression 이벤트가 발생하면 광고 노출수를 카운팅하고, AdVideoComplete가 발생하면 다음 컨텐츠를 재생하는 식인데, 처음 봤을때는 좀 복잡해보였지만 패턴을 알고나니 크게 어렵진 않았다.

## 둘의 차이점

정리하면 둘은 완전히 다른 영역의 기술이다.

| 구분 | FCM | VPAID |
| --- | --- | --- |
| 정식 명칭 | Firebase Cloud Messaging | Video Player-Ad Interface Definition |
| 목적 | 서버에서 클라이언트로 푸시알림 전송 | 비디오 플레이어와 광고 유닛 간 상호작용 표준 |
| 주로 쓰이는 곳 | 모바일 앱 푸시알림, 채팅알림 등 | 동영상 프리롤/미드롤 광고 |
| 만든곳 | Google (Firebase) | IAB (Interactive Advertising Bureau) |
| 핵심 개념 | 토큰, 토픽, 메시지 | Ad Unit, 이벤트, 메서드(initAd, startAd 등) |

FCM은 사용자에게 메시지를 전달하는 파이프라인이고, VPAID는 동영상 광고가 플레이어 위에서 어떻게 동작해야하는지의 규약이다. 사용 목적도 동작방식도 관련 생태계도 완전히 다르다.

## 추가로 알아두면 좋은 것

VPAID는 사실 업계에서 점점 <strong>SIMID(Secure Interactive Media Interface Definition)</strong>로 대체되고 있는 추세라고 한다. VPAID가 JavaScript를 직접 실행하다보니 보안문제나 광고사기(Ad Fraud) 이슈가 있었고, 이걸 개선하기위해 IAB에서 새로운 표준을 만든건데, 아직까지 VPAID를 사용하는 광고 시스템이 많아서 완전히 대체되려면 시간이 좀 더 걸릴 것 같다.

FCM도 마찬가지로 토큰관리나 포그라운드/백그라운드 처리 같은 부분에서 삽질할 수 있는 포인트가 꽤 있는데, 이 부분은 나중에 따로 정리해볼 생각이다.

둘 다 실무에서 만날 수 있는 기술이니까 최소한 "이게 뭐하는건지" 정도는 알아두면 도움이 될 것 같다. 특히 FCM은 모바일 앱 개발한다면 거의 필수로 만지게 되고, VPAID는 애드테크(Ad Tech)나 미디어 플랫폼쪽에서 일한다면 한번쯤은 마주치게 되는 것 같다.
