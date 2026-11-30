# CAU School AI

누구나 무료로 쓸 수 있는 ChatGPT 스타일 웹사이트입니다. 배포 주소: https://causchoolai.web.app

## 구조

```
public/            # 프론트엔드 (Firebase Hosting)
  index.html
  style.css
  app.js           # /api/chat 호출, 스트리밍 표시, 대화 기록은 브라우저에만 저장
functions/         # 백엔드 (Cloud Functions, 서울 리전)
  index.js         # OpenAI API 프록시: 키 보관, 요청 검증, 간단한 요청 제한
firebase.json      # /api/chat → chat 함수로 연결
```

**API 키는 코드나 저장소에 넣지 않습니다.** 브라우저 코드에 키를 넣으면 누구나 개발자 도구로 키를 가져갈 수 있습니다. 키는 Firebase Secret Manager에만 저장하고 Cloud Function이 서버에서 OpenAI를 호출합니다.

## 처음 설정

1. Firebase 프로젝트를 **Blaze(종량제) 요금제**로 변경 (Cloud Functions에서 외부 API를 호출하려면 필요)
2. Firebase CLI 설치 및 로그인
   ```bash
   npm install -g firebase-tools
   firebase login
   ```
3. 함수 의존성 설치
   ```bash
   cd functions && npm install && cd ..
   ```
4. OpenAI API 키를 시크릿으로 저장 (프롬프트에 키를 붙여넣기)
   ```bash
   firebase functions:secrets:set OPENAI_API_KEY
   ```
5. 배포
   ```bash
   firebase deploy --only functions,hosting
   ```

모델은 기본 `gpt-4o-mini`이며, 배포 시 `OPENAI_MODEL` 파라미터로 바꿀 수 있습니다.

## 무료 서비스 운영 시 주의

- OpenAI 대시보드에서 **월 사용 한도(Usage limit)** 를 꼭 설정하세요. 공개 사이트는 남용될 수 있습니다.
- 현재 요청 제한(IP당 1분 15회)은 함수 인스턴스 메모리 기반의 간단한 방식입니다. 정식 운영 시 Firebase App Check, Firestore 기반 사용량 제한, 로그인(Firebase Auth) 추가를 권장합니다.
