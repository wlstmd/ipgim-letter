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

`main`에 푸시하면 GitHub Actions가 `ghcr.io/wlstmd/ipgim-letter` 이미지를 빌드해 올립니다(포트 3000). 링크 미리보기 이미지를 위해 저장소 변수 `NEXT_PUBLIC_SITE_URL`에 실제 주소를 넣고 다시 빌드해 주세요.
