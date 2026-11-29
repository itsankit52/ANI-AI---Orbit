const crypto = require('crypto');

function writeSseEvent(res, eventName, payload) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function createChatController({ ollamaService, conversationService }) {
  async function chat(req, res, next) {
    const { message, conversationId } = req.validatedChat;
    const abortController = new AbortController();

    const onResponseClose = () => {
      if (!res.writableEnded) {
        abortController.abort(new Error('CLIENT_DISCONNECTED'));
      }
    };
    res.on('close', onResponseClose);

    try {
      const conversation = conversationService.getOrCreateConversation(conversationId);
      const contextMessages = conversationService.buildContextMessages(conversation.id, message);

      const result = await ollamaService.chat({
        messages: contextMessages,
        signal: abortController.signal,
      });

      const saved = conversationService.appendTurn(conversation.id, message, result.content);

      res.status(200).json({
        success: true,
        data: {
          conversationId: conversation.id,
          conversationTitle: saved.conversation.title,
          model: result.model,
          userMessage: saved.userMsg,
          assistantMessage: saved.assistantMsg,
        },
      });
    } catch (error) {
      next(error);
    } finally {
      res.removeListener('close', onResponseClose);
    }
  }

  async function streamChat(req, res) {
    const { message, conversationId } = req.validatedChat;
    const conversation = conversationService.getOrCreateConversation(conversationId);
    const contextMessages = conversationService.buildContextMessages(conversation.id, message);
    const assistantMessageId = crypto.randomUUID();

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const abortController = new AbortController();
    let finalized = false;
    let clientDisconnected = false;
    let accumulated = '';

    const onResponseClose = () => {
      if (!res.writableEnded && !finalized) {
        clientDisconnected = true;
        abortController.abort(new Error('CLIENT_DISCONNECTED'));
      }
    };
    res.on('close', onResponseClose);

    writeSseEvent(res, 'start', {
      conversationId: conversation.id,
      messageId: assistantMessageId,
    });

    try {
      await ollamaService.streamChat({
        messages: contextMessages,
        signal: abortController.signal,
        onToken: (token) => {
          if (finalized || clientDisconnected) return;
          accumulated += token;
          writeSseEvent(res, 'chunk', { token });
        },
        onDone: ({ model, content, doneReason }) => {
          if (finalized || clientDisconnected) return;
          finalized = true;

          const finalText = content || accumulated;
          const saved = conversationService.appendTurn(conversation.id, message, finalText);

          writeSseEvent(res, 'done', {
            conversationId: conversation.id,
            conversationTitle: saved.conversation.title,
            model,
            doneReason,
            userMessage: saved.userMsg,
            assistantMessage: saved.assistantMsg,
          });
          res.end();
        },
      });

      if (!finalized && !clientDisconnected) {
        finalized = true;
        const saved = conversationService.appendTurn(conversation.id, message, accumulated);
        writeSseEvent(res, 'done', {
          conversationId: conversation.id,
          conversationTitle: saved.conversation.title,
          userMessage: saved.userMsg,
          assistantMessage: saved.assistantMsg,
        });
        res.end();
      }
    } catch (error) {
      if (finalized) return;
      finalized = true;

      if (error.code === 'REQUEST_CANCELLED' && clientDisconnected) {
        if (accumulated.trim()) {
          conversationService.appendTurn(conversation.id, message, accumulated);
        }
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }

      if (!res.writableEnded) {
        writeSseEvent(res, 'error', {
          code: error.code || 'STREAM_ERROR',
          message: error.message || 'Streaming failed.',
          details: error.details || null,
        });
        res.end();
      }
    } finally {
      res.removeListener('close', onResponseClose);
    }
  }

  return {
    chat,
    streamChat,
  };
}

module.exports = {
  createChatController,
};
