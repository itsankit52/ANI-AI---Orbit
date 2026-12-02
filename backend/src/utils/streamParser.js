/**
 * Incremental parser for OpenAI-compatible Server-Sent Event streams
 * (e.g. GroqCloud Chat Completions with stream: true).
 *
 * - Buffers partial lines across network chunks.
 * - Accepts LF, CRLF and bare CR line endings (including CRLF split across chunks).
 * - Ignores comment lines (": keep-alive") and non-data fields.
 * - Joins multi-line `data:` fields per the SSE spec.
 * - Stops on `data: [DONE]`.
 * - Never throws on malformed JSON; reports it through onMalformed instead.
 */
function createSseParser({ onData, onDone, onMalformed } = {}) {
  let buffer = '';
  let dataLines = [];
  let finished = false;

  function dispatchEvent() {
    if (dataLines.length === 0) return;
    const raw = dataLines.join('\n');
    dataLines = [];

    if (raw.trim() === '[DONE]') {
      finished = true;
      onDone?.();
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      onMalformed?.();
      return;
    }
    onData?.(parsed);
  }

  function processLine(line) {
    if (finished) return;
    if (line === '') {
      dispatchEvent();
      return;
    }
    if (line.startsWith(':')) return;

    const colonIndex = line.indexOf(':');
    const field = colonIndex === -1 ? line : line.slice(0, colonIndex);
    let value = colonIndex === -1 ? '' : line.slice(colonIndex + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    if (field === 'data') {
      dataLines.push(value);
    }
  }

  function drainLines(isFinal) {
    while (!finished) {
      const lfIndex = buffer.indexOf('\n');
      const crIndex = buffer.indexOf('\r');
      if (lfIndex === -1 && crIndex === -1) break;

      let lineEnd;
      let terminatorLength = 1;
      if (crIndex !== -1 && (lfIndex === -1 || crIndex < lfIndex)) {
        // A trailing CR may be the first half of a CRLF split across chunks.
        if (crIndex === buffer.length - 1 && !isFinal) break;
        lineEnd = crIndex;
        if (buffer[crIndex + 1] === '\n') terminatorLength = 2;
      } else {
        lineEnd = lfIndex;
      }

      const line = buffer.slice(0, lineEnd);
      buffer = buffer.slice(lineEnd + terminatorLength);
      processLine(line);
    }
  }

  function push(chunkText) {
    if (!chunkText || finished) return;
    buffer += chunkText;
    drainLines(false);
  }

  function flush() {
    if (finished) return;
    drainLines(true);
    if (buffer) {
      processLine(buffer);
      buffer = '';
    }
    dispatchEvent();
  }

  return {
    push,
    flush,
    isDone: () => finished,
  };
}

module.exports = {
  createSseParser,
};
