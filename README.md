# 입김 편지

김 서린 창문에 손가락으로 글씨를 써서 링크로 보냅니다. 받은 사람이 마이크에 입김을 불면 글씨가 떠올랐다가 사라집니다.

```bash
npm run dev
```

마이크는 `localhost`나 HTTPS에서만 켜집니다.

- `lib/letter.ts` 획을 압축해 URL 해시(`/w#…`)에 담고 푼다. 서버와 DB가 없다.
- `lib/breath.ts` 마이크 소리에서 입김을 골라낸다. 소리는 저장하거나 전송하지 않는다.
- `lib/glass.ts` 유리, 김, 물방울, 눈 (WebGL2)
- `lib/scene.ts` 창밖 풍경과 성에

배포 주소가 Vercel 기본값이 아니면 링크 미리보기 이미지를 위해 `NEXT_PUBLIC_SITE_URL`을 넣어주세요.
