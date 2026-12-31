import test from 'node:test';
import assert from 'node:assert/strict';
import { createUIMessageStream, createUIMessageStreamResponse, readUIMessageStream, type UIMessage } from 'ai';
import { transport } from '../lib/ai/chat-transport';
import { conversationContext } from '../lib/ai/context';
import { imageArtifacts, imageId } from '../lib/ai/image-artifacts';
import { asksForEdit, imageCatalog, priorImages } from '../lib/ai/image-history';
import { withoutSummaries } from '../lib/ai/progress';
import { viewImageTool } from '../lib/ai/view-image';
import { snapshotMessages } from '../lib/chat-history';
import { readReference } from '../lib/local-images';

function file(name: string) {
  return { type: 'file' as const, filename: name, mediaType: 'image/png', url: 'data:image/png;base64,' + btoa(name) };
}

const history: UIMessage[] = [
  { id: 'upload', role: 'user', parts: [file('one.png'), file('two.png'), { type: 'text', text: 'Make a landscape' }] },
  { id: 'generated', role: 'assistant', parts: [file('landscape.png')] },
  { id: 'ask', role: 'user', parts: [{ type: 'text', text: 'Compare the second upload with the result.' }] },
];

test('history labels retain source and order without transmitting the original files', async () => {
  const wire = withoutSummaries(history);
  const catalog = imageCatalog(wire);
  assert.deepEqual([...catalog.keys()], [...priorImages(history).keys()]);
  assert.equal(catalog.get('img3')?.parent, imageId('generated'));
  const context = JSON.stringify(await conversationContext(wire));
  assert.match(context, /Uploaded image img2/);
  assert.match(context, /Generated image img3/);
  assert.doesNotMatch(JSON.stringify(wire), /base64/);
  assert.equal(priorImages(history.slice(-1)).size, 0);
  await assert.rejects(readReference({ ...file('url'), url: 'https://example.invalid/other.png' }));
});

test('a single client lookup sends only the selected files, in order, as one streamed reply', async t => {
  const ticket = crypto.randomUUID();
  const calls: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/api/chat');
    const body = JSON.parse(String(init.body));
    calls.push(body);
    assert.doesNotMatch(JSON.stringify(body.messages), /base64/);
    if (calls.length === 1) assert.equal(body.view, undefined);
    else assert.deepEqual(body.view, { ticket, images: [file('two.png').url, file('landscape.png').url] });
    return createUIMessageStreamResponse({ stream: createUIMessageStream({
      execute({writer}) {
        writer.write({type:'start',messageId: 'reply' + calls.length});
        if (calls.length === 1) {
          writer.write({ type: 'data-viewImage', transient: true, data: { ids: ['img2','img3'], ticket } });
        } else {
          writer.write({type:'text-start',id:'answer'});
          writer.write({type:'text-delta',id:'answer',delta:'Compared.'});
          writer.write({type:'text-end',id:'answer'});
        }
        writer.write({type:'finish'});
      },
    }) });
  });
  const stream = await transport.sendMessages({ trigger: 'submit-message', chatId:'test',
    messages:history, messageId:undefined, abortSignal:undefined });
  let reply;
  for await (const item of readUIMessageStream({ stream, terminateOnError:true })) reply = item;
  assert.equal(calls.length, 2);
  assert.equal(reply?.id, 'reply1');
  assert.ok(reply?.parts.some(p => p.type === 'text' && p.text === 'Compared.'));
  assert.doesNotMatch(JSON.stringify(reply), /base64|ticket/);
});

test('unknown IDs cannot request files and only one lookup is issued per turn', async () => {
  let requests = 0;
  const tool = viewImageTool({write() {}, merge() {}, onError: undefined}, new Set(['img1']), 1,
    async () => { requests++; return crypto.randomUUID(); });
  const attempt = (id: string) => tool.viewImage.execute!({imageIds:[id]}, {toolCallId:'view',messages:[],context:{}});
  assert.match(JSON.stringify(await attempt('not-in-chat')), /invalid_reference/);
  assert.equal(requests, 0);
  await attempt('img1');
  await attempt('img1');
  assert.equal(requests, 1);
});

test('automatic edits stay in the source version history after saving', () => {
  const messages = snapshotMessages([...history, { id:'revision', role:'assistant', parts:[
    {type:'tool-viewImage', toolCallId:'look', state:'output-available',input:{imageIds:['img3']},output:{available:true}},
    {type:'tool-generateImage', toolCallId:'edit', state:'output-available',input:{prompt:'edit'},
      output:{available:true,imageParentId:imageId('generated')}},
    file('revision.png'),
  ] }]);
  assert.equal(imageArtifacts(messages).get(imageId('revision'))?.series, imageId('generated'));
  assert.doesNotMatch(JSON.stringify(messages), /tool-viewImage/);
});

test('visual edits are distinct from questions and text requests', () => {
  for (const text of ['Make the previous image darker.', 'Can you remove the background?', 'Crop it', 'Please edit my uploaded photo']) {
    assert.equal(asksForEdit(text), true, text);
  }
  for (const text of ['Make a logo for my business', 'Create a picture of my dog', 'Describe my image', 'What colour is it?', 'Explain how to edit this image', 'Do not edit this image', 'Make a website using the image']) {
    assert.equal(asksForEdit(text), false, text);
  }
});

test('missing local references are reported without substituting another image', async t => {
  const ticket = crypto.randomUUID();
  const bodies: { view?: {ticket: string; images: unknown[]} }[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return createUIMessageStreamResponse({ stream: createUIMessageStream({
      execute({writer}) {
        writer.write({type:'start'});
        if (bodies.length === 1) {
          writer.write({type:'data-viewImage',transient:true,data:{ticket,ids:['img9']}});
        }
        writer.write({type:'finish'});
      },
    }) });
  });
  const stream = await transport.sendMessages({trigger:'submit-message',messages:history,
    chatId:'missing',messageId:undefined,abortSignal:undefined});
  await stream.pipeTo(new WritableStream());
  assert.deepEqual(bodies[1].view,{ticket,images:[null]});
  assert.doesNotMatch(JSON.stringify(bodies),/base64/);
});
