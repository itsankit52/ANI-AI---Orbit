# Orbit AI Assistant

### Intelligence Beyond Boundaries.

## About

Orbit AI Assistant is an AI-powered personal assistant, developed by Ankit Thakur, designed to make everyday interactions with artificial intelligence simple, intuitive, and productive.

It allows users to ask questions, explore ideas, solve problems, learn new concepts, and get assistance with various tasks through natural language conversations.

With an intuitive interface and real-time AI responses, Orbit AI provides a smooth conversational experience for both everyday users and developers.

## What Orbit AI Can Do

### 1. Intelligent Conversations

- Answer questions across a wide range of topics.
- Understand natural language queries.
- Maintain context throughout conversations.
- Handle follow-up questions.
- Provide clear and relevant explanations.

### 2. Programming Assistance

- Explain programming concepts.
- Generate code in different programming languages.
- Debug and troubleshoot code.
- Help understand errors and exceptions.
- Explain algorithms and data structures.
- Assist with web development and software engineering.

### 3. Learning and Education

- Explain complex topics in simple language.
- Help with mathematics and logical reasoning.
- Provide step-by-step explanations.
- Summarize educational content.
- Assist with technical interview preparation.

### 4. Writing and Productivity

- Generate content and ideas.
- Improve and rewrite text.
- Summarize information.
- Help with emails and professional writing.
- Assist with brainstorming and problem-solving.

### 5. Smart Chat Experience

- Create and manage multiple conversations.
- Access previous chat history.
- Search conversations.
- Rename and delete conversations.
- Generate responses in real time.
- Stop or regenerate AI responses.
- Copy messages and code snippets.

## Key Features

- **AI-Powered Responses:** Get intelligent answers to a variety of questions.
- **Real-Time Streaming:** Watch responses appear as they are generated.
- **Context-Aware Conversations:** Ask follow-up questions without repeatedly explaining the context.
- **Chat History:** Access and manage previous conversations.
- **Markdown Support:** View structured answers with headings, lists, tables, and formatted text.
- **Code Highlighting:** Read programming code with syntax highlighting.
- **Dark and Light Mode:** Switch between themes according to your preference.
- **Responsive Interface:** Use Orbit AI across desktop, tablet, and mobile devices.
- **Collapsible Sidebar:** Access chat history and navigation through a convenient sidebar.

## Technology Stack

- React.js
- JavaScript
- Vite
- CSS
- Node.js
- Express.js
- Server-Sent Events (SSE)
- GroqCloud (OpenAI-compatible Chat Completions API)

## AI Provider

Orbit AI generates responses with [GroqCloud](https://console.groq.com) using the `openai/gpt-oss-20b` model by default. The backend calls Groq's OpenAI-compatible Chat Completions API and streams answers to the browser over Server-Sent Events. Messages are sent to GroqCloud for processing.

The Groq API key is used only by the backend and is never sent to the frontend. If the key is missing, the server still starts and the app shows the AI assistant as offline.

### Backend environment variables (`backend/.env`)

| Variable | Required | Default |
| --- | --- | --- |
| `GROQ_API_KEY` | Yes | - |
| `GROQ_BASE_URL` | No | `https://api.groq.com/openai/v1` |
| `GROQ_MODEL` | No | `openai/gpt-oss-20b` |
| `AI_MAX_COMPLETION_TOKENS` | No | `4096` |
| `AI_REASONING_EFFORT` | No | `low` (`low`, `medium`, `high`) |
| `CLIENT_URL` | No | `http://localhost:5173` (comma-separated list allowed) |

See `backend/.env.example` for the full list.

### Tests

```bash
cd backend
npm test                     # unit tests, no API key required
LIVE_GROQ=1 npm test         # also runs live GroqCloud tests (needs GROQ_API_KEY)
```

## Project Vision

The goal of Orbit AI Assistant is to provide a simple, accessible, and efficient AI-powered platform where users can learn, develop, explore ideas, and solve everyday problems through intelligent conversations.

## Author

**Ankit Thakur**

B.Tech Computer Science and Engineering Student

- Portfolio: https://ankit5.netlify.app/

---

**Orbit AI Assistant**

*Intelligence Beyond Boundaries.*
