# Название и миниатюра в ссылках
Страница-посредник на поддомене `s.kontur-3d.asia`. Основной сайт, старые ссылки и напечатанные QR не меняются. Сейчас выключено.

1. Бесплатный аккаунт на dash.cloudflare.com.
2. Workers & Pages → Create → Pages → загрузить папку с одним файлом `_worker.js`, имя проекта, например `kontur-s`.
3. В проекте: Custom domains → `s.kontur-3d.asia`. В DNS у ps.kz добавить запись CNAME: имя `s`, значение `<проект>.pages.dev`. Серверы имён не менять.
4. `backend/schema26.sql` (2027-01-01) и `schema27.sql` (номер договора, 2027-01-02) в Supabase уже выполнены.
5. В `js/sharecard.js` вписать `SHARE_HOST = 'https://s.kontur-3d.asia'`, опубликовать.
6. В следующей версии приложения добавить этот адрес в AndroidManifest.xml и `.well-known/assetlinks.json` в страницу-посредник.
