/**
 * Incremental NDJSON parser for Ollama streaming responses.
 * Safely buffers partial lines across TCP/HTTP stream chunks.
 */
function createNdjsonParser(onObject) {
  let buffer = '';

  function push(chunkText) {
    if (!chunkText) return;
    buffer += chunkText;

    let newlineIndex = buffer.indexOf('\n');
    while (newlineIndex !== -1) {
      const line = buffer.slice(0, newlineIndex).trim();
      buffer = buffer.slice(newlineIndex + 1);

      if (line) {
        const parsed = JSON.parse(line);
        onObject(parsed);
      }

      newlineIndex = buffer.indexOf('\n');
    }
  }

  function flush() {
    const remaining = buffer.trim();
    buffer = '';
    if (remaining) {
      const parsed = JSON.parse(remaining);
      onObject(parsed);
    }
  }

  return { push, flush };
}

module.exports = {
  createNdjsonParser,
};
