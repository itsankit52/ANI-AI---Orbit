const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { createSseParser } = require('../src/utils/streamParser');

function collect() {
  const out = { data: [], malformed: 0, done: 0 };
  const parser = createSseParser({
    onData: (d) => out.data.push(d),
    onMalformed: () => {
      out.malformed += 1;
    },
    onDone: () => {
      out.done += 1;
    },
  });
  return { parser, out };
}

describe('OpenAI-compatible SSE parser', () => {
  it('reassembles frames split across arbitrary chunk boundaries', () => {
    const { parser, out } = collect();
    parser.push('da');
    parser.push('ta: {"a":');
    parser.push('1}\n');
    parser.push('\ndata: {"a":2}\n\n');
    parser.flush();
    assert.deepEqual(out.data, [{ a: 1 }, { a: 2 }]);
  });

  it('supports LF, CRLF, bare CR and a CRLF split across chunks', () => {
    const { parser, out } = collect();
    parser.push('data: {"n":1}\r\n\r\n');
    parser.push('data: {"n":2}\r');
    parser.push('\n\r\n');
    parser.push('data: {"n":3}\r\r');
    parser.push('data: {"n":4}\n\n');
    parser.flush();
    assert.deepEqual(
      out.data.map((d) => d.n),
      [1, 2, 3, 4]
    );
  });

  it('ignores comments, non-data fields and empty events', () => {
    const { parser, out } = collect();
    parser.push(': keep-alive\n\nevent: message\nid: 7\nretry: 100\ndata: {"ok":true}\n\n\n\n');
    parser.flush();
    assert.deepEqual(out.data, [{ ok: true }]);
  });

  it('joins multi-line data fields', () => {
    const { parser, out } = collect();
    parser.push('data: {"a":\ndata: 5}\n\n');
    assert.deepEqual(out.data, [{ a: 5 }]);
  });

  it('stops on [DONE] and ignores anything after it', () => {
    const { parser, out } = collect();
    parser.push('data: {"x":1}\n\ndata: [DONE]\n\ndata: {"x":2}\n\n');
    parser.flush();
    assert.equal(out.done, 1);
    assert.equal(parser.isDone(), true);
    assert.deepEqual(out.data, [{ x: 1 }]);
  });

  it('reports malformed JSON without throwing and keeps parsing', () => {
    const { parser, out } = collect();
    assert.doesNotThrow(() => parser.push('data: {not json\n\ndata: {"y":1}\n\n'));
    assert.equal(out.malformed, 1);
    assert.deepEqual(out.data, [{ y: 1 }]);
  });

  it('dispatches a trailing frame without a blank line on flush', () => {
    const { parser, out } = collect();
    parser.push('data: {"z":1}');
    assert.equal(out.data.length, 0);
    parser.flush();
    assert.deepEqual(out.data, [{ z: 1 }]);
  });
});
