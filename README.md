# CAU School AI

누구나 무료로 쓸 수 있는 ChatGPT 스타일 웹사이트입니다. 배포 주소: https://causchoolai.web.app

카드 등록 없이 무료 플랜만 사용합니다.
- **화면(프론트엔드)**: Firebase Hosting, Spark 무료 플랜
- **API 키 보관 + OpenAI 호출(백엔드)**: Cloudflare Workers 무료 플랜 (하루 10만 요청)

> OpenAI API 사용료는 별도로 청구됩니다. OpenAI 대시보드에서 월 사용 한도를 꼭 설정하세요.

## 구조

```
public/            # Firebase Hosting
  index.html
  config.js        # ← Worker 주소(API_URL)를 여기에 입력
  app.js
  style.css
worker/            # Cloudflare Worker (OpenAI 프록시)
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
   npx wrangler secret put OPENAI_API_KEY
   cd ..
   ```
   `wrangler deploy`가 출력하는 `https://causchoolai-api.○○○.workers.dev` 주소를 `public/config.js`에 넣습니다.
2. 사이트 배포
   ```bash
   npx firebase-tools deploy --only hosting
   ```

모델은 `worker/wrangler.toml`의 `OPENAI_MODEL`에서 바꿀 수 있습니다.
