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

The no-key voice and calendar flow needs only `npm run dev`. To test free-form
AI chat locally, keep Vite running and start the API proxy in a second terminal.
Set `GROQ_API_KEY` in the API process environment to enable server-provided chat,
or configure your own compatible key in Settings:

```bash
npm run start:ai
```

## Docker

With Docker and Compose installed, run `docker compose up --build` from the clone,
then open http://localhost:3000. No `.env` file or API key is required for
on-device logging and calendar checks. The built frontend runs on port 3000 and
the API on port 3001. Free-form chat requires a server `GROQ_API_KEY` or your
own compatible key in Settings. `.dockerignore` excludes local environment
files and Git history.

## No key required

The core flow works without an API key:

1. Open Feather and tap the microphone.
2. Speak a log or a calendar question.
3. Browser speech recognition creates the transcript.
4. Feather parses it on the device and shows a review card or answer.
5. Confirmed items appear on the Calendar page.

Typed input uses the same on-device path. Calendar questions, corrections, landmark dates, custom symptoms, and event logging are available without a key. Demo Mode uses a separate storage namespace and never reads or writes the real vault.

Free-form AI chat sends your message, recent conversation, and relevant saved
cycle or calendar context to Feather's API, which forwards it to Groq when the
server has a `GROQ_API_KEY`. This can happen without entering your own key in
Settings. You can instead use a compatible key from Settings; chat then uses
your selected provider. If neither key is configured, Feather reports that AI
chat is unavailable rather than inventing an answer. Never commit a real key.
`.env.example` contains placeholders only.

Calendar creation, corrections, calendar/history reads and prediction answers are resolved on-device before any optional AI request, including when a key is configured. The model cannot choose a different calendar target or date. Logs and calendar changes require on-screen confirmation before they are stored.

`npm test` includes deterministic decisions, BYOK routing, mocked provider responses, transport failures and rendering checks. It is not proof of real-provider behavior. To check a real Groq response, supply `GROQ_API_KEY` in your process environment and run `npm run test:live`; this command fails if the key is missing or the reply falls back to the parser. Never put the key in a tracked file.

## Checks

```bash
npm test
npx tsc --noEmit
npm run build
```

Feather is for logging and planning, not diagnosis or medical advice.
