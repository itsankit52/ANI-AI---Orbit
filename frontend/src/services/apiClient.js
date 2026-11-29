const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5001').replace(/\/+$/, '');

async function requestJson(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) {
    const message =
      data?.error?.message || `Request failed with status ${response.status}.`;
    const error = new Error(message);
    error.code = data?.error?.code || 'API_ERROR';
    error.details = data?.error?.details || null;
    error.status = response.status;
    throw error;
  }

  return data.data;
}

export function getAiStatus() {
  return requestJson('/api/ai/status');
}

export function getAiModels() {
  return requestJson('/api/ai/models');
}

export function listConversations() {
  return requestJson('/api/conversations');
}

export function createConversation(title = 'New Conversation') {
  return requestJson('/api/conversations', {
    method: 'POST',
    body: JSON.stringify({ title }),
  });
}

export function getConversation(conversationId) {
  return requestJson(`/api/conversations/${encodeURIComponent(conversationId)}`);
}

export function deleteConversation(conversationId) {
  return requestJson(`/api/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'DELETE',
  });
}

export function clearConversation(conversationId) {
  return requestJson(`/api/conversations/${encodeURIComponent(conversationId)}/clear`, {
    method: 'POST',
  });
}

function parseSseBlock(block) {
  const lines = block.split(/\r?\n/);
  let eventName = 'message';
  const dataLines = [];

  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return null;
  const rawData = dataLines.join('\n');
  let parsed = rawData;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    // Keep string if non-JSON
  }
  return { event: eventName, data: parsed };
}

export async function streamChat({
  conversationId,
  message,
  signal,
  onStart,
  onToken,
  onDone,
  onError,
}) {
  const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(conversationId ? { conversationId } : {}),
      message,
    }),
    signal,
  });

  if (!response.ok) {
    const errorPayload = await response.json().catch(() => null);
    const err = new Error(
      errorPayload?.error?.message || `Streaming request failed (${response.status}).`
    );
    err.code = errorPayload?.error?.code || 'STREAM_HTTP_ERROR';
    err.details = errorPayload?.error?.details || null;
    throw err;
  }

  if (!response.body) {
    throw new Error('Streaming response body is unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let receivedDone = false;
  let receivedError = false;

  const processBuffer = () => {
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() || '';

    for (const block of blocks) {
      if (!block.trim()) continue;
      const evt = parseSseBlock(block);
      if (!evt) continue;

      if (evt.event === 'start') {
        onStart?.(evt.data);
      } else if (evt.event === 'chunk') {
        if (evt.data?.token) {
          onToken?.(evt.data.token);
        }
      } else if (evt.event === 'done') {
        receivedDone = true;
        onDone?.(evt.data);
      } else if (evt.event === 'error') {
        receivedError = true;
        const err = new Error(evt.data?.message || 'AI streaming failed.');
        err.code = evt.data?.code || 'STREAM_ERROR';
        err.details = evt.data?.details || null;
        onError?.(err);
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    processBuffer();
  }

  const tail = decoder.decode();
  if (tail) {
    buffer += tail;
  }
  if (buffer.trim()) {
    buffer += '\n\n';
    processBuffer();
  }

  if (!receivedDone && !receivedError && !signal?.aborted) {
    onDone?.({ conversationId });
  }
}
