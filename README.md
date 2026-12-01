# CAU School AI

누구나 무료로 쓸 수 있는 ChatGPT 스타일 웹사이트입니다. 배포 주소: https://causchoolai.web.app

카드 등록 없이 무료 플랜만 사용합니다.
- **화면(프론트엔드)**: Firebase Hosting, Spark 무료 플랜
- **API 키 보관 + AI 호출(백엔드)**: Cloudflare Workers 무료 플랜 (하루 10만 요청)
- **AI 모델**: Google Gemini API 무료 등급 (https://aistudio.google.com/apikey 에서 키 발급)

> Gemini 무료 등급은 분당/일일 요청 수 제한이 있고, 입력 내용이 Google 서비스 개선에 쓰일 수 있습니다. 개인정보는 입력하지 않도록 안내하세요.

## 구조

```
public/            # Firebase Hosting
  index.html
  config.js        # ← Worker 주소(API_URL)를 여기에 입력
  app.js
  style.css
worker/            # Cloudflare Worker (Gemini 프록시)
  wrangler.toml
  src/index.js
```

API 키는 코드나 저장소에 넣지 않습니다. Cloudflare 시크릿에만 저장합니다.

## 배포

1. Worker 배포 (처음이면 브라우저에서 Cloudflare 무료 가입/로그인)
   ```bash
   cd worker
   npx wrangler login
   npx wrangler deploy
   npx wrangler secret put GEMINI_API_KEY
   cd ..
   ```
   `wrangler deploy`가 출력하는 `https://causchoolai-api.○○○.workers.dev` 주소를 `public/config.js`에 넣습니다.
2. 사이트 배포
   ```bash
   npx firebase-tools deploy --only hosting
   ```

모델은 `worker/wrangler.toml`의 `AI_MODEL`에서 바꿀 수 있습니다.
