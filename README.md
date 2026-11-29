# Feather

Feather is a private, voice-first menstrual cycle companion. It turns spoken or typed notes into reviewable cycle logs, keeps confirmed data on the device, and shows saved plans and logs on the Calendar page.

## Run from a fresh clone

Requirements: Node.js 20 or newer and a current Chrome or Edge browser.

```bash
git clone https://github.com/shuaib-mk/feather-project.git
cd feather-project
npm ci
npm run dev
```

Open the local URL printed by Vite. To verify the production build:

```bash
npm run build
```

The no-key voice and calendar flow needs only `npm run dev`. To test optional
AI chat locally, keep Vite running and start the API proxy in a second terminal:

```bash
npm run start:ai
```

## Docker

With Docker and Compose installed, run `docker compose up --build` from the clone,
then open http://localhost:3000. No `.env` file or API key is required. The built
frontend runs on port 3000 and the API on port 3001. Optional AI uses your own key
in Settings. `.dockerignore` excludes local environment files and Git history.

## No key required

The core flow works without an API key:

1. Open Feather and tap the microphone.
2. Speak a log or a calendar question.
3. Browser speech recognition creates the transcript.
4. Feather parses it on the device and shows a review card or answer.
5. Confirmed items appear on the Calendar page.

Typed input uses the same on-device path. Calendar questions, corrections, landmark dates, custom symptoms, and event logging are available without a key. Demo Mode uses a separate storage namespace and never reads or writes the real vault.

Optional AI chat can use a user-supplied compatible API key from Settings. Without one, Feather clearly says that optional chat needs your key; it does not invent an answer. Never commit a real key. `.env.example` contains placeholders only.

With a key configured, the optional AI dynamically chooses from validated tools for logging, correcting a pending item, reading the relevant calendar slice, querying a compact history summary, resolving landmarks, and checking event overlap. Tool results are validated by Feather, and logs or calendar changes still require an on-screen confirmation before they are stored.

## Checks

```bash
npm test
npx tsc --noEmit
npm run build
```

Feather is for logging and planning, not diagnosis or medical advice.
