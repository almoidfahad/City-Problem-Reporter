// Local scripted OpenAI-compatible endpoint used only to capture the chatbot screenshot offline.
const http = require('http');
function chunk(delta, finish = null) {
  return 'data: ' + JSON.stringify({ id: 'chatcmpl-demo', object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: 'gpt-4o-mini', choices: [{ index: 0, delta, finish_reason: finish }] }) + '\n\n';
}
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', async () => {
    const data = JSON.parse(body || '{}');
    const msgs = data.messages || [];
    const last = msgs[msgs.length - 1] || {};
    const firstUser = msgs.find((m) => m.role === 'user');
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const sendText = async (text) => {
      res.write(chunk({ role: 'assistant', content: '' }));
      for (const part of text.match(/.{1,6}/gsu)) { res.write(chunk({ content: part })); await new Promise((r) => setTimeout(r, 15)); }
      res.write(chunk({}, 'stop')); res.end('data: [DONE]\n\n');
    };
    if (last.role === 'tool') {
      return sendText('ধন্যবাদ! উপরের সারসংক্ষেপটি দেখে নিন — সব ঠিক থাকলে "নিশ্চিত করে জমা দিন" চাপুন।');
    }
    const content = typeof last.content === 'string' ? last.content : '';
    const gps = /\[Shared GPS location: ([\d.]+), ([\d.]+)(?: — ([^\]]+))?\]/.exec(content);
    if (gps) {
      const args = {
        title: 'মিরপুর ১০ গোলচত্বরে রাস্তায় বড় গর্ত',
        description: (firstUser && firstUser.content.replace(/\[.*?\]/g, '').trim()) || 'রাস্তায় বড় গর্ত হয়েছে।',
        category: 'POTHOLE', latitude: Number(gps[1]), longitude: Number(gps[2]),
        address: gps[3] || 'Mirpur 10 Roundabout, Mirpur, Dhaka 1216',
      };
      res.write(chunk({ role: 'assistant', content: null, tool_calls: [{ index: 0, id: 'call_demo_1', type: 'function', function: { name: 'create_complaint', arguments: '' } }] }));
      res.write(chunk({ tool_calls: [{ index: 0, function: { arguments: JSON.stringify(args) } }] }));
      res.write(chunk({}, 'tool_calls'));
      return res.end('data: [DONE]\n\n');
    }
    return sendText('শুনে খারাপ লাগল! মনে হচ্ছে এটি রাস্তায় গর্তের সমস্যা। গর্তটি ঠিক কোথায়? নিচের "লোকেশন শেয়ার করুন" বাটনে চাপ দিন অথবা ঠিকানা লিখুন।');
  });
}).listen(4010, '127.0.0.1', () => console.log('mock AI on 4010'));
