const express = require('express');
const axios = require('axios');
const crypto = require('crypto');
const path = require('path');

const app = express();

// ==================== MIDDLEWARE ====================
app.use('/webhook/line', express.json({
  verify: (req, res, buf) => { req.rawBody = buf; }
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
  next();
});

// ==================== CONFIG ====================
const FB_PAGE_TOKEN = process.env.FB_PAGE_TOKEN;
const FB_VERIFY_TOKEN = process.env.FB_VERIFY_TOKEN || 'ddshopchat2024';
const LINE_TOKEN = process.env.LINE_TOKEN;
const LINE_SECRET = process.env.LINE_SECRET || '';
const DEMO_MODE = process.env.DEMO_MODE === 'true' || (!FB_PAGE_TOKEN && !LINE_TOKEN);

// ==================== IN-MEMORY STORE ====================
let conversations = {};
let customers = {};
let quickReplies = [
  { id: 'qr1', text: 'สวัสดีค่ะ ยินดีให้บริการนะคะ 😊', label: '👋 ทักทาย' },
  { id: 'qr2', text: 'กำลังเช็กออเดอร์ให้ค่ะ รอสักครู่นะคะ', label: '📦 เช็กออเดอร์' },
  { id: 'qr3', text: 'มีสินค้าค่ะ ยังมีสต็อกอยู่นะคะ 😊', label: '✅ มีสินค้า' },
  { id: 'qr4', text: 'ขออภัยค่ะ สินค้าตอนนี้หมดสต็อกแล้วค่ะ', label: '❌ สินค้าหมด' },
  { id: 'qr5', text: 'ขอบคุณที่ใช้บริการนะคะ 🙏', label: '🙏 ขอบคุณ' },
  { id: 'qr6', text: 'จัดส่งแล้วค่ะ เลขพัสดุจะส่งให้ภายหลังนะคะ', label: '🚚 จัดส่งแล้ว' },
];

// ==================== HELPER FUNCTIONS ====================
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

function addMessage(id, platform, senderName, text, fromMe = false, msgType = 'text', mediaUrl = null) {
  if (!conversations[id]) {
    conversations[id] = {
      id, platform,
      name: senderName,
      messages: [],
      lastMsg: '',
      lastTime: new Date().toISOString(),
      unread: 0,
      avatar: senderName.charAt(0).toUpperCase(),
      status: 'active'
    };
  }
  if (!customers[id]) {
    customers[id] = {
      id, name: senderName, platform,
      totalChats: 0,
      firstSeen: new Date().toISOString(),
      lastSeen: new Date().toISOString(),
      labels: [], notes: ''
    };
  }

  const msg = {
    id: generateId(),
    text, fromMe,
    time: new Date().toISOString(),
    type: msgType, mediaUrl,
    status: fromMe ? 'sent' : 'received'
  };

  conversations[id].messages.push(msg);
  conversations[id].lastMsg = msgType === 'text' ? text : `[${msgType}]`;
  conversations[id].lastTime = new Date().toISOString();
  conversations[id].name = senderName;
  if (!fromMe) conversations[id].unread = (conversations[id].unread || 0) + 1;
  customers[id].totalChats++;
  customers[id].lastSeen = new Date().toISOString();
  return msg;
}

function verifyLineSignature(body, signature) {
  if (!LINE_SECRET) return true;
  const hash = crypto.createHmac('SHA256', LINE_SECRET).update(body).digest('base64');
  return hash === signature;
}

// ==================== FACEBOOK WEBHOOK ====================
app.get('/webhook/facebook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === FB_VERIFY_TOKEN) {
    console.log('✅ Facebook Webhook verified!');
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

app.post('/webhook/facebook', async (req, res) => {
  const body = req.body;
  if (body.object === 'page') {
    for (const entry of (body.entry || [])) {
      for (const event of (entry.messaging || [])) {
        try {
          if (event.message && !event.message.is_echo) {
            const senderId = event.sender.id;
            let text = event.message.text || '';
            let msgType = 'text';
            let mediaUrl = null;
            if (event.message.attachments?.length > 0) {
              const att = event.message.attachments[0];
              msgType = att.type || 'file';
              mediaUrl = att.payload?.url || null;
              if (!text) text = `[${msgType === 'image' ? 'รูปภาพ' : msgType === 'video' ? 'วิดีโอ' : 'ไฟล์'}]`;
            }
            const name = await getFBUserName(senderId);
            addMessage(senderId, 'facebook', name, text, false, msgType, mediaUrl);
            console.log(`📨 FB: ${name} → ${text}`);
          }
        } catch (err) {
          console.error('FB webhook error:', err.message);
        }
      }
    }
    res.status(200).send('EVENT_RECEIVED');
  } else {
    res.sendStatus(404);
  }
});

async function getFBUserName(userId) {
  if (!FB_PAGE_TOKEN) return 'ลูกค้า Facebook';
  try {
    const res = await axios.get(`https://graph.facebook.com/${userId}`, {
      params: { fields: 'name', access_token: FB_PAGE_TOKEN }, timeout: 5000
    });
    return res.data.name || 'ลูกค้า Facebook';
  } catch { return 'ลูกค้า Facebook'; }
}

async function sendFBMessage(recipientId, text) {
  if (!FB_PAGE_TOKEN) throw new Error('FB_PAGE_TOKEN ยังไม่ได้ตั้งค่า');
  return axios.post('https://graph.facebook.com/v19.0/me/messages', {
    recipient: { id: recipientId }, message: { text }
  }, { params: { access_token: FB_PAGE_TOKEN }, timeout: 10000 });
}

// ==================== LINE WEBHOOK ====================
app.post('/webhook/line', (req, res) => {
  if (LINE_SECRET && req.rawBody) {
    const sig = req.headers['x-line-signature'];
    if (!verifyLineSignature(req.rawBody, sig)) return res.sendStatus(403);
  }
  const events = req.body.events || [];
  for (const event of events) {
    try {
      if (event.type === 'message') {
        const userId = event.source.userId;
        let text = '', msgType = 'text', mediaUrl = null;
        switch (event.message.type) {
          case 'text': text = event.message.text; break;
          case 'image': text = '[รูปภาพ]'; msgType = 'image'; break;
          case 'video': text = '[วิดีโอ]'; msgType = 'video'; break;
          case 'audio': text = '[เสียง]'; msgType = 'audio'; break;
          case 'sticker': text = '[สติกเกอร์]'; msgType = 'sticker'; break;
          case 'location': text = `[ตำแหน่ง: ${event.message.address || 'ไม่ระบุ'}]`; msgType = 'location'; break;
          case 'file': text = `[ไฟล์: ${event.message.fileName || ''}]`; msgType = 'file'; break;
          default: text = `[${event.message.type}]`; msgType = event.message.type;
        }
        getLINEUserName(userId).then(name => {
          addMessage(userId, 'line', name, text, false, msgType, mediaUrl);
          console.log(`📨 LINE: ${name} → ${text}`);
        });
      } else if (event.type === 'follow') {
        const userId = event.source.userId;
        getLINEUserName(userId).then(name => {
          addMessage(userId, 'line', name, '✨ เพิ่มเพื่อนใหม่', false, 'system');
        });
      }
    } catch (err) {
      console.error('LINE webhook error:', err.message);
    }
  }
  res.status(200).json({ status: 'ok' });
});

async function getLINEUserName(userId) {
  if (!LINE_TOKEN) return 'ลูกค้า LINE';
  try {
    const res = await axios.get(`https://api.line.me/v2/bot/profile/${userId}`, {
      headers: { Authorization: `Bearer ${LINE_TOKEN}` }, timeout: 5000
    });
    return res.data.displayName || 'ลูกค้า LINE';
  } catch { return 'ลูกค้า LINE'; }
}

async function sendLINEMessage(userId, text) {
  if (!LINE_TOKEN) throw new Error('LINE_TOKEN ยังไม่ได้ตั้งค่า');
  return axios.post('https://api.line.me/v2/bot/message/push', {
    to: userId, messages: [{ type: 'text', text }]
  }, {
    headers: { Authorization: `Bearer ${LINE_TOKEN}`, 'Content-Type': 'application/json' },
    timeout: 10000
  });
}

// ==================== API ====================
app.get('/api/conversations', (req, res) => {
  const list = Object.values(conversations).sort((a, b) => new Date(b.lastTime) - new Date(a.lastTime));
  res.json(list.map(c => ({
    id: c.id, platform: c.platform, name: c.name,
    lastMsg: c.lastMsg, lastTime: c.lastTime,
    unread: c.unread, avatar: c.avatar, status: c.status,
    messageCount: c.messages.length
  })));
});

app.get('/api/conversations/:id/messages', (req, res) => {
  const conv = conversations[req.params.id];
  if (!conv) return res.json([]);
  conversations[req.params.id].unread = 0;
  res.json(conv.messages);
});

app.post('/api/conversations/:id/send', async (req, res) => {
  const { id } = req.params;
  const { text } = req.body;
  if (!text?.trim()) return res.status(400).json({ error: 'ข้อความว่างเปล่า' });
  const conv = conversations[id];
  if (!conv) return res.status(404).json({ error: 'ไม่พบการสนทนา' });

  try {
    if (DEMO_MODE) {
      const msg = addMessage(id, conv.platform, 'แอดมิน', text.trim(), true);
      return res.json({ success: true, message: msg });
    }
    if (conv.platform === 'facebook') await sendFBMessage(id, text.trim());
    else if (conv.platform === 'line') await sendLINEMessage(id, text.trim());
    const msg = addMessage(id, conv.platform, 'แอดมิน', text.trim(), true);
    res.json({ success: true, message: msg });
  } catch (err) {
    console.error('❌ Send error:', err.message);
    res.status(500).json({ error: `ส่งไม่สำเร็จ: ${err.message}` });
  }
});

app.post('/api/conversations/:id/read', (req, res) => {
  const conv = conversations[req.params.id];
  if (!conv) return res.status(404).json({ error: 'Not found' });
  conv.unread = 0;
  res.json({ success: true });
});

app.get('/api/customers/:id', (req, res) => {
  const c = customers[req.params.id];
  if (!c) return res.status(404).json({ error: 'Not found' });
  res.json(c);
});

app.post('/api/customers/:id/labels', (req, res) => {
  const { label } = req.body;
  if (!label) return res.status(400).json({ error: 'Label required' });
  if (!customers[req.params.id]) return res.status(404).json({ error: 'Not found' });
  if (!customers[req.params.id].labels.includes(label)) customers[req.params.id].labels.push(label);
  res.json(customers[req.params.id]);
});

app.delete('/api/customers/:id/labels/:label', (req, res) => {
  if (!customers[req.params.id]) return res.status(404).json({ error: 'Not found' });
  customers[req.params.id].labels = customers[req.params.id].labels.filter(l => l !== decodeURIComponent(req.params.label));
  res.json(customers[req.params.id]);
});

app.post('/api/customers/:id/notes', (req, res) => {
  if (!customers[req.params.id]) return res.status(404).json({ error: 'Not found' });
  customers[req.params.id].notes = req.body.notes || '';
  res.json(customers[req.params.id]);
});

app.get('/api/quick-replies', (req, res) => res.json(quickReplies));

app.post('/api/quick-replies', (req, res) => {
  const { label, text } = req.body;
  if (!label || !text) return res.status(400).json({ error: 'Missing data' });
  const qr = { id: 'qr_' + generateId(), label, text };
  quickReplies.push(qr);
  res.json(qr);
});

app.delete('/api/quick-replies/:id', (req, res) => {
  quickReplies = quickReplies.filter(q => q.id !== req.params.id);
  res.json({ success: true });
});

app.get('/api/stats', (req, res) => {
  const all = Object.values(conversations);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todayChats = all.filter(c => new Date(c.lastTime) >= today);
  res.json({
    total: all.length,
    unread: all.filter(c => c.unread > 0).length,
    facebook: all.filter(c => c.platform === 'facebook').length,
    line: all.filter(c => c.platform === 'line').length,
    todayMessages: todayChats.reduce((s, c) => s + c.messages.filter(m => new Date(m.time) >= today).length, 0),
    todayChats: todayChats.length
  });
});

app.get('/api/status', (req, res) => {
  res.json({
    status: 'running', demoMode: DEMO_MODE,
    facebook: !!FB_PAGE_TOKEN, line: !!LINE_TOKEN,
    uptime: process.uptime(),
    conversations: Object.keys(conversations).length
  });
});

// ==================== DEMO DATA ====================
if (DEMO_MODE) {
  console.log('🎮 Demo Mode ON — loading sample data');
  const now = new Date();
  const demoData = [
    { id: 'demo_fb_1', platform: 'facebook', name: 'สมชาย มงคล', labels: ['ลูกค้าใหม่', 'สนใจ Premium'], messages: [
      { text: 'สวัสดีครับ สนใจสินค้าตัวนี้ครับ', fromMe: false, min: 30 },
      { text: 'สวัสดีค่ะ ยินดีให้บริการนะคะ 😊 สนใจรุ่นไหนคะ?', fromMe: true, min: 28 },
      { text: 'รุ่น Premium ครับ ราคาเท่าไหร่?', fromMe: false, min: 25 },
      { text: 'รุ่น Premium ราคา 1,290 บาทค่ะ ฟรีค่าส่งเลยนะคะ', fromMe: true, min: 23 },
      { text: 'โอเค สั่งเลยครับ', fromMe: false, min: 5 },
    ]},
    { id: 'demo_line_1', platform: 'line', name: 'พิมพ์ใจ สุขสวัสดิ์', labels: [], messages: [
      { text: 'สอบถามเรื่องสินค้าค่ะ', fromMe: false, min: 120 },
      { text: 'ยินดีค่ะ สอบถามได้เลยนะคะ', fromMe: true, min: 118 },
      { text: 'มีสี Rose Gold ไหมคะ', fromMe: false, min: 115 },
      { text: 'มีค่ะ เหลืออยู่ 3 ชิ้นค่ะ', fromMe: true, min: 113 },
      { text: 'พรุ่งนี้จะโอนนะคะ', fromMe: false, min: 60 },
    ]},
    { id: 'demo_fb_2', platform: 'facebook', name: 'วิชัย ศรีทอง', labels: [], messages: [
      { text: 'เช็กออเดอร์ #1234 หน่อยครับ', fromMe: false, min: 15 },
      { text: 'รอสักครู่นะคะ กำลังเช็กให้ค่ะ', fromMe: true, min: 13 },
      { text: 'ออเดอร์จัดส่งแล้วค่ะ เลขพัสดุ TH12345678 ค่ะ', fromMe: true, min: 10 },
      { text: 'ขอบคุณครับ', fromMe: false, min: 8 },
    ]},
    { id: 'demo_line_2', platform: 'line', name: 'อารียา จันทร์เพ็ญ', labels: ['ต้องติดตาม'], messages: [
      { text: 'สินค้าที่สั่งยังไม่ได้รับเลยค่ะ', fromMe: false, min: 45 },
      { text: 'ขออภัยด้วยนะคะ ขอเช็กให้ค่ะ ช่วยบอกเลขออเดอร์ด้วยนะคะ', fromMe: true, min: 43 },
      { text: 'ออเดอร์ #5678 ค่ะ', fromMe: false, min: 40 },
    ]},
    { id: 'demo_fb_3', platform: 'facebook', name: 'ธนพล รุ่งเรือง', labels: [], messages: [
      { text: 'มีโปรโมชั่นอะไรบ้างครับตอนนี้', fromMe: false, min: 2 },
    ]},
    { id: 'demo_line_3', platform: 'line', name: 'นภา แก้วสุวรรณ', labels: ['VIP', 'โอนแล้ว'], messages: [
      { text: '[รูปภาพ]', fromMe: false, min: 180 },
      { text: 'อยากได้แบบนี้ค่ะ มีไหมคะ', fromMe: false, min: 179 },
      { text: 'มีค่ะ รุ่น Classic เลยนะคะ ราคา 890 บาทค่ะ', fromMe: true, min: 175 },
      { text: 'สั่ง 2 ชิ้นได้ไหมคะ ส่ง Kerry นะคะ', fromMe: false, min: 170 },
      { text: 'ได้ค่ะ รวม 1,780 บาท ฟรีค่าส่งเลยค่ะ', fromMe: true, min: 168 },
      { text: 'โอนแล้วค่ะ', fromMe: false, min: 150 },
      { text: 'ได้รับแล้วค่ะ จัดส่งให้ภายในวันนี้นะคะ ขอบคุณค่ะ 🙏', fromMe: true, min: 145 },
    ]},
  ];

  demoData.forEach(d => {
    d.messages.forEach((msg, i) => {
      const time = new Date(now.getTime() - msg.min * 60000);
      if (!conversations[d.id]) {
        conversations[d.id] = {
          id: d.id, platform: d.platform, name: d.name,
          messages: [], lastMsg: '', lastTime: time.toISOString(),
          unread: 0, avatar: d.name.charAt(0), status: 'active'
        };
      }
      if (!customers[d.id]) {
        customers[d.id] = {
          id: d.id, name: d.name, platform: d.platform,
          totalChats: 0, firstSeen: time.toISOString(),
          lastSeen: time.toISOString(), labels: d.labels || [], notes: ''
        };
      }
      conversations[d.id].messages.push({
        id: generateId() + i, text: msg.text, fromMe: msg.fromMe,
        time: time.toISOString(), type: 'text', mediaUrl: null,
        status: msg.fromMe ? 'sent' : 'received'
      });
      conversations[d.id].lastMsg = msg.text;
      conversations[d.id].lastTime = time.toISOString();
      if (!msg.fromMe) conversations[d.id].unread++;
      customers[d.id].totalChats++;
    });
  });
}

// ==================== SERVE & START ====================
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🚀 DDShopChat running on port ${PORT}`);
  console.log(`   Demo: ${DEMO_MODE ? '✅ ON' : '❌ OFF'} | FB: ${FB_PAGE_TOKEN ? '✅' : '❌'} | LINE: ${LINE_TOKEN ? '✅' : '❌'}\n`);
});
