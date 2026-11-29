# IMPLEMENTATION PLAN — ANI AI Assistant 2.0

## 1. Target Architecture

ANI AI Assistant 2.0 upgrades the existing HTML/CSS/Vanilla JS application into a modular full-stack architecture while preserving 100% of existing features, visual identity, and interactions.

```text
ANI - AI/
├── backend/                     # Node.js + Express (CommonJS) API & Ollama proxy
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.js           # Startup env validation & configuration
│   │   │   └── prompts.js       # ANI configurable system prompt
│   │   ├── controllers/
│   │   │   ├── aiController.js
│   │   │   ├── chatController.js
│   │   │   ├── conversationController.js
│   │   │   └── healthController.js
│   │   ├── middleware/
│   │   │   ├── errorHandler.js
│   │   │   ├── rateLimiter.js
│   │   │   └── validateRequest.js
│   │   ├── routes/
│   │   │   ├── aiRoutes.js
│   │   │   ├── chatRoutes.js
│   │   │   ├── conversationRoutes.js
│   │   │   └── healthRoutes.js
│   │   ├── services/
│   │   │   ├── conversationService.js
│   │   │   └── ollamaService.js
│   │   ├── utils/
│   │   │   ├── AppError.js
│   │   │   └── streamParser.js
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/                   # Backend & AI integration tests
│   ├── .env.example
│   └── package.json
├── frontend/                    # Vite + React (JavaScript) SPA
│   ├── public/
│   │   └── UI Image.png         # Existing core image asset
│   ├── src/
│   │   ├── assets/
│   │   │   └── logo At.png      # Existing brand logo asset
│   │   ├── components/
│   │   │   ├── AnimatedBackground.jsx
│   │   │   ├── Header.jsx
│   │   │   ├── AICore.jsx
│   │   │   ├── VoiceControlPanel.jsx
│   │   │   ├── SystemControlsPanel.jsx
│   │   │   ├── WeatherWidget.jsx
│   │   │   ├── SystemStatusWidget.jsx
│   │   │   ├── ChatPanel.jsx
│   │   │   ├── ChatMessage.jsx
│   │   │   ├── MarkdownRenderer.jsx
│   │   │   ├── ConversationSidebar.jsx
│   │   │   ├── UserGuideModal.jsx
│   │   │   └── Footer.jsx
│   │   ├── context/
│   │   │   └── AssistantContext.jsx
│   │   ├── data/
│   │   │   └── commands.js      # Guide command definitions (migrated from guide.js)
│   │   ├── hooks/
│   │   │   ├── useClock.js
│   │   │   ├── useBattery.js
│   │   │   ├── useNetwork.js
│   │   │   ├── useWeather.js
│   │   │   ├── useSpeech.js
│   │   │   └── useChatStream.js
│   │   ├── services/
│   │   │   └── apiClient.js     # Backend HTTP & SSE stream client
│   │   ├── styles/
│   │   │   └── ani.css          # Migrated style.css + AI chat HUD styles
│   │   ├── utils/
│   │   │   ├── commandProcessor.js # Local command & math evaluator (safe parser)
│   │   │   └── urlValidator.js     # Safe URL validation for Markdown links
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   ├── vite.config.js
│   ├── .env.example
│   └── package.json
├── PROJECT_ANALYSIS.md
├── IMPLEMENTATION_PLAN.md
├── README.md
├── .env.example
└── .gitignore
```

---

## 2. Phase-by-Phase Execution Plan

### Phase 1: Frontend Migration to React + Vite (Preserve All Existing Features)
- Scaffold `frontend/` with Vite + React (JavaScript, no TypeScript).
- Install `@fortawesome/fontawesome-free` (fixing duplicate CDN links while preserving all icons) and keep Google Fonts (`Orbitron`, `Exo 2`).
- Migrate `style.css` to `frontend/src/styles/ani.css`:
  - Preserve every CSS variable, gradient, glass panel, 3D AI Core ring animation, voice visualizer bar style, modal transitions, and responsive media queries.
  - Fix the duplicate `@keyframes float` collision by naming the particle animation `@keyframes particleFloat`.
- Migrate all existing components & hooks:
  - `AnimatedBackground`: 50 memoized particles, `.nebula`, `.grid-lines`.
  - `Header`: Logo, `#openGuideBtn` with ripple effect, live Clock/Date, Battery status, Network status.
  - `AICore`: `.core-halo`, 10 `.ring` elements with `UI Image.png` in `.ring-9`, `.core-status`, `.core-pulse`, dynamic state styling (`Idle`, `Listening`, `Processing`, `Speaking`).
  - `VoiceControlPanel`: `Listening` / `Processing` indicators, 8-bar `voiceVisualizer`, `Activate ANI-AI` / `Deactivate ANI-AI` buttons, timestamped `Command Log` (XSS-safe React rendering).
  - `SystemControlsPanel`: `Voice Mode` / `Text Mode` toggle, `#textCommandInput` (disabled in Voice Mode, enabled/focused in Text Mode, Enter to submit), `WeatherWidget` (geolocation + London fallback + refresh + icon mapping), `SystemStatusWidget` (AI Core, Voice Module, Speech Synthesis, Network, plus Ollama AI Engine indicator).
  - `UserGuideModal`: Migrated `guide.js` `commands` catalog with `[placeholder]` highlighting, backdrop/Escape close, single clean state-driven modal.
  - `Footer`: Command example chips & copyright.
  - `commandProcessor.js`: Migrate all local commands (greetings, mode switch, math with a safe recursive-descent arithmetic parser instead of `new Function`, website navigation with word-boundary fix for `"x"`, Google search, time, weather, reload/back/forward, battery, network, help, guide, clear log, thank you, goodbye).
- Verify all migrated features run cleanly with zero console errors and a passing `vite build`.

### Phase 2: Node.js + Express Backend & Ollama Integration
- Initialize `backend/` using CommonJS (`require` / `module.exports`).
- Implement `env.js` validating `PORT`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `CLIENT_URL`, `REQUEST_TIMEOUT_MS`, `MAX_MESSAGE_LENGTH`, and `MAX_CONTEXT_MESSAGES`.
- Implement `ollamaService.js`:
  - `checkHealth()` / `getStatus()`: probes `${OLLAMA_BASE_URL}/api/tags`, checks whether `OLLAMA_MODEL` is available, returns actionable setup guidance if Ollama is offline or model is missing (never auto-pulls models).
  - `listModels()`: returns locally installed models.
  - `chat()` and `streamChat()`: calls `POST ${OLLAMA_BASE_URL}/api/chat` with `AbortController` timeout and client-disconnect cancellation.
- Implement `streamParser.js` for NDJSON line buffering across partial HTTP stream chunks.
- Implement `conversationService.js`:
  - In-memory `Map` keyed by `conversationId` ensuring strict isolation between threads.
  - Enforces message ordering (`user` / `assistant`) and trims older turns to stay within context window limits while preserving the system prompt and recent context.
- Implement API routes:
  - `GET /api/health`
  - `GET /api/ai/status`
  - `GET /api/ai/models`
  - `POST /api/chat`
  - `POST /api/chat/stream` (SSE)
  - `GET /api/conversations`, `POST /api/conversations`, `GET /api/conversations/:id`, `DELETE /api/conversations/:id`, `POST /api/conversations/:id/clear`
- Implement security & reliability middleware: CORS restriction to `CLIENT_URL`, `helmet`, `express.json({ limit: '64kb' })`, `express-rate-limit`, input validation, centralized error handler (never leaking internal config or stack traces in production).

### Phase 3: AI Chat UI, SSE Streaming & Markdown Rendering
- Build `ChatPanel`, `ConversationSidebar`, `ChatMessage`, and `MarkdownRenderer` using `react-markdown`, `remark-gfm`, `rehype-sanitize`, and `rehype-highlight` (`highlight.js`).
- Features in Chat UI:
  - Multi-conversation sidebar/switcher (New Conversation, switch thread, delete thread, clear conversation).
  - User and AI message bubbles with timestamps.
  - Empty state with quick-start general & technical prompt chips.
  - Auto-scroll to latest token/message.
  - `Enter` to send, `Shift + Enter` for newline, Send button, Stop Generation button (aborts `fetch` SSE stream cleanly), Retry button on failed messages, and optional Speak button / auto-TTS toggle.
  - Markdown rendering for headings, paragraphs, bold/italic, lists, tables, blockquotes, inline code, syntax-highlighted code blocks with Copy button, and sanitized external links (`http:` / `https:` only with `rel="noopener noreferrer"`).
- Connect `commandProcessor.js` fallback: any voice or text command that is not a built-in local browser/system command routes to the active AI conversation stream so users can ask ANI any general question by voice or text!

### Phase 4: Comprehensive Testing & Verification
- Verify frontend production build (`npm run build`).
- Run automated backend & AI integration tests covering:
  - Health, AI status, models endpoints.
  - Conversation CRUD & context isolation across multiple conversations.
  - Validation (empty messages, oversized messages, invalid IDs).
  - Ollama unavailable & missing model error handling.
  - Live Ollama tests (if Ollama daemon/model is running, or verified against both live/mocked + live status checks, clearly reporting exact conditions).
  - Stream interruption / abort handling.
  - Safe math parser & command processor unit tests.
- Start frontend + backend and verify live UI rendering, console cleanliness, and end-to-end interactions.

### Phase 5: Documentation & Final Polish
- Update `.gitignore`, root `.env.example`, `backend/.env.example`, `frontend/.env.example`.
- Write comprehensive `README.md` (with Windows setup instructions, Ollama installation, model installation, API documentation, and troubleshooting).
- Verify all files and report exact test results.
