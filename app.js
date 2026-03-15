/* WaterBiz App v2 - Full Google Sheets Sync */

let APP = {
  user: null,
  currentPage: 'dashboard',
  editingCustomer: null,
  searchTimeout: null,
  syncTimeout: null,
  webhookUrl: null,
  syncing: false,
  settings: { businessName: 'Water Supply Business' }
};

// ─── Init ──────────────────────────────────────────────────────────────────
async function initApp() {
  await initDB();
  const savedUser = localStorage.getItem('wb_user');
  const savedUrl  = localStorage.getItem('wb_webhook');
  if (savedUrl) APP.webhookUrl = savedUrl;

  if (savedUser) {
    APP.user = JSON.parse(savedUser);
    showApp();
    // Pull latest data from Google Sheets on startup
    if (APP.webhookUrl) {
      showSyncBanner('Syncing your data…');
      await pullFromSheets();
      hideSyncBanner();
    }
  } else {
    showLogin();
  }
  registerServiceWorker();
  scheduleNotifications();
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

// ─── Auth ──────────────────────────────────────────────────────────────────
function showLogin() {
  document.getElementById('loginScreen').style.display = 'flex';
  document.getElementById('appShell').style.display    = 'none';
}

function showApp() {
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('appShell').style.display    = 'flex';
  const n = APP.user?.name || 'User';
  ['userAvatar','drawerAvatar'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = n[0]?.toUpperCase() || 'U';
  });
  ['userName','drawerName'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = n;
  });
  const de = document.getElementById('drawerEmail');
  if (de) de.textContent = APP.user?.email || '';

  const h = new Date().getHours();
  const grEl = document.getElementById('greeting');
  if (grEl) grEl.textContent = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  const dateEl = document.getElementById('todayDate');
  if (dateEl) dateEl.textContent = new Date().toLocaleDateString('en-IN', { weekday:'long', year:'numeric', month:'long', day:'numeric' });

  navigateTo('dashboard');
}

function simulateGoogleLogin() {
  const name = document.getElementById('loginNameInput')?.value?.trim();
  if (!name) { toast('Please enter your name first', 'error'); return; }
  const userId = 'user_' + name.toLowerCase().replace(/\s+/g,'_');
  APP.user = { id: userId, name, email: userId + '@waterbiz.app', loginTime: new Date().toISOString() };
  localStorage.setItem('wb_user', JSON.stringify(APP.user));

  const webhookUrl = localStorage.getItem('wb_webhook');
  if (webhookUrl) {
    APP.webhookUrl = webhookUrl;
    showApp();
    showSyncBanner('Loading your data from Google Sheets…');
    pullFromSheets().then(() => { hideSyncBanner(); toast('Data loaded! Welcome back ' + name + ' 👋', 'success'); });
  } else {
    showApp();
    toast('Welcome ' + name + '! Setup Google Sheets sync in Settings to use across devices.', 'info');
    // Show setup prompt after 2 seconds
    setTimeout(() => showSheetsSetupPrompt(), 2000);
  }
}

function logout() {
  localStorage.removeItem('wb_user');
  APP.user = null;
  showLogin();
}

// ─── Google Sheets Sync ────────────────────────────────────────────────────
async function callSheets(action, data = {}) {
  if (!APP.webhookUrl) return null;
  try {
    const res = await fetch(APP.webhookUrl, {
      method: 'POST',
      body: JSON.stringify({ action, data, userId: APP.user?.id || 'default' }),
      headers: { 'Content-Type': 'text/plain' } // Apps Script needs text/plain to avoid CORS preflight
    });
    return await res.json();
  } catch (err) {
    console.warn('Sheets sync error:', err);
    return null;
  }
}

async function pullFromSheets() {
  if (!APP.webhookUrl || !APP.user) return;
  try {
    const url = APP.webhookUrl + '?userId=' + encodeURIComponent(APP.user.id);
    const res = await fetch(url);
    const d   = await res.json();
    if (!d.ok) return;

    // Merge remote data into local IndexedDB (remote wins for conflicts)
    if (d.customers?.length) {
      for (const c of d.customers) {
        const existing = await CustomerDB.get(c.id);
        if (!existing || new Date(c.updatedAt) >= new Date(existing.updatedAt || 0)) {
          await dbPut('customers', c);
        }
      }
    }
    if (d.deliveries?.length) {
      for (const dv of d.deliveries) {
        const existing = await DeliveryDB.get(dv.id);
        if (!existing || new Date(dv.updatedAt) >= new Date(existing.updatedAt || 0)) {
          await dbPut('deliveries', dv);
        }
      }
    }
    if (d.payments?.length) {
      for (const p of d.payments) {
        const existing = await dbGet('payments', p.id);
        if (!existing) await dbPut('payments', p);
      }
    }
  } catch (err) {
    console.warn('Pull from sheets error:', err);
  }
}

async function pushToSheets() {
  if (!APP.webhookUrl || !APP.user || APP.syncing) return;
  APP.syncing = true;
  showSyncBanner('Syncing…');
  try {
    const [customers, deliveries, payments] = await Promise.all([
      CustomerDB.getAll(),
      DeliveryDB.getAll(),
      PaymentDB.getAll()
    ]);
    await callSheets('sync_all', { customers, deliveries, payments });
  } catch (err) {
    console.warn('Push to sheets error:', err);
  }
  APP.syncing = false;
  hideSyncBanner();
}

function triggerSync() {
  clearTimeout(APP.syncTimeout);
  APP.syncTimeout = setTimeout(pushToSheets, 1500);
}

function showSyncBanner(msg) {
  let el = document.getElementById('syncBanner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'syncBanner';
    el.style.cssText = 'position:fixed;top:0;left:0;right:0;background:#0066ff;color:#fff;text-align:center;font-size:12px;font-weight:600;padding:6px;z-index:9999;transition:opacity .3s';
    document.body.appendChild(el);
  }
  el.textContent = '☁️ ' + msg;
  el.style.opacity = '1';
}

function hideSyncBanner() {
  const el = document.getElementById('syncBanner');
  if (el) el.style.opacity = '0';
}

// ─── Sheets Setup Prompt ───────────────────────────────────────────────────
function showSheetsSetupPrompt() {
  const modal = document.getElementById('setupModal');
  if (modal) modal.classList.add('open');
  const overlay = document.getElementById('modalOverlay');
  if (overlay) overlay.classList.add('open');
}

async function saveWebhookAndSync() {
  const url = document.getElementById('setupWebhookInput')?.value?.trim();
  if (!url || !url.startsWith('https://script.google.com')) {
    toast('Please paste a valid Google Apps Script URL', 'error');
    return;
  }
  localStorage.setItem('wb_webhook', url);
  APP.webhookUrl = url;
  closeModal('setupModal');
  toast('Connected! Syncing your data…', 'success');
  showSyncBanner('First time sync…');
  await pushToSheets();
  hideSyncBanner();
  toast('✅ All data synced to Google Sheets!', 'success');
}

// ─── Navigation ────────────────────────────────────────────────────────────
async function navigateTo(page) {
  APP.currentPage = page;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const pageEl = document.getElementById('page-' + page);
  if (pageEl) pageEl.classList.add('active');
  const navEl = document.querySelector(`.nav-item[data-page="${page}"]`);
  if (navEl) navEl.classList.add('active');
  closeDrawer();
  switch(page) {
    case 'dashboard': await loadDashboard(); break;
    case 'add-sale':  await initAddSale();  break;
    case 'customers': await loadCustomers(); break;
    case 'credit':    await loadCreditCustomers(); break;
    case 'reports':   await loadReports();  break;
    case 'history':   await loadHistory();  break;
    case 'settings':  await loadSettings(); break;
  }
  window.scrollTo(0, 0);
}

// ─── Dashboard ─────────────────────────────────────────────────────────────
async function loadDashboard() {
  const today = new Date().toISOString().split('T')[0];
  const [todayDeliveries, allCustomers, creditCustomers] = await Promise.all([
    DeliveryDB.getByDate(today),
    CustomerDB.getAll(),
    CustomerDB.getCreditCustomers()
  ]);

  const totalSales      = todayDeliveries.reduce((s,d)=>s+d.totalAmount,0);
  const totalCash       = todayDeliveries.filter(d=>d.paymentType==='Cash').reduce((s,d)=>s+(d.amountReceived||0),0);
  const totalCredit     = todayDeliveries.filter(d=>d.paymentType==='Credit').reduce((s,d)=>s+d.totalAmount,0);
  const totalOnline     = todayDeliveries.filter(d=>['UPI','Online'].includes(d.paymentType)).reduce((s,d)=>s+(d.amountReceived||0),0);
  const totalCans       = todayDeliveries.reduce((s,d)=>s+(d.quantity||0),0);
  const totalPending    = creditCustomers.reduce((s,c)=>s+(c.creditBalance||0),0);
  const activeCustomers = allCustomers.filter(c=>c.status==='active').length;

  animateNumber('stat-sales', totalSales, true);
  animateNumber('stat-customers', todayDeliveries.length, false);
  animateNumber('stat-cash', totalCash, true);
  animateNumber('stat-credit', totalCredit, true);
  animateNumber('stat-online', totalOnline, true);
  animateNumber('stat-pending', totalPending, true);
  animateNumber('stat-cans', totalCans, false);
  animateNumber('stat-active', activeCustomers, false);

  // Sync indicator
  const syncEl = document.getElementById('syncStatus');
  if (syncEl) {
    syncEl.textContent = APP.webhookUrl ? '☁️ Synced with Google Sheets' : '📴 Local only — set up sync in Settings';
    syncEl.style.color = APP.webhookUrl ? '#00c896' : '#ffc107';
  }

  const recentEl = document.getElementById('recent-deliveries');
  if (recentEl) {
    const recent = [...todayDeliveries].sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'')).slice(0,5);
    if (!recent.length) {
      recentEl.innerHTML = `<div class="empty-state"><div class="empty-icon">📦</div><p>No deliveries today yet</p><button class="btn btn-primary" onclick="navigateTo('add-sale')">+ Add First Delivery</button></div>`;
    } else {
      recentEl.innerHTML = recent.map(d => deliveryCardHTML(d)).join('');
    }
  }
  await renderMiniChart();
}

function deliveryCardHTML(d) {
  const ptColors = { Cash:'#00c896', Credit:'#ff6b35', UPI:'#0066ff', Online:'#9c27b0' };
  const ptColor = ptColors[d.paymentType] || '#94a3b8';
  return `<div class="delivery-card" onclick="showDeliveryDetail('${d.id}')">
    <div class="dc-icon">💧</div>
    <div class="dc-body">
      <div class="dc-name">${d.customerName||'Customer'}</div>
      <div class="dc-meta">${d.quantity||0} cans • ${d.pricePerCan?'₹'+d.pricePerCan+'/can':''}</div>
    </div>
    <div class="dc-right">
      <div class="dc-amount">₹${(d.totalAmount||0).toLocaleString('en-IN')}</div>
      <div class="dc-type" style="background:${ptColor}22;color:${ptColor}">${d.paymentType}</div>
    </div>
  </div>`;
}

async function renderMiniChart() {
  const ctx = document.getElementById('miniChart')?.getContext('2d');
  if (!ctx) return;
  destroyChart('miniChart');
  const labels=[], data=[];
  for (let i=6;i>=0;i--) {
    const d=new Date(); d.setDate(d.getDate()-i);
    const ds=d.toISOString().split('T')[0];
    const dels=await DeliveryDB.getByDate(ds);
    labels.push(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]);
    data.push(dels.reduce((s,x)=>s+x.totalAmount,0));
  }
  activeCharts['miniChart'] = new Chart(ctx, {
    type:'line',
    data:{labels,datasets:[{data,borderColor:'#0066ff',backgroundColor:'#0066ff22',fill:true,tension:0.4,pointRadius:3,pointBackgroundColor:'#0066ff'}]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>`₹${c.parsed.y.toLocaleString('en-IN')}`}}},
      scales:{x:{ticks:{color:'#64748b',font:{size:9}},grid:{color:'#1e2d4a'}},y:{ticks:{color:'#64748b',font:{size:9},callback:v=>'₹'+v.toLocaleString('en-IN')},grid:{color:'#1e2d4a20'}}}}
  });
}

function animateNumber(id, target, isCurrency) {
  const el=document.getElementById(id); if(!el) return;
  const duration=600, startTime=performance.now();
  const update=(now)=>{
    const p=Math.min((now-startTime)/duration,1), e=1-Math.pow(1-p,3);
    const cur=Math.round(e*target);
    el.textContent=isCurrency?'₹'+cur.toLocaleString('en-IN'):cur.toLocaleString('en-IN');
    if(p<1) requestAnimationFrame(update);
  };
  requestAnimationFrame(update);
}

// ─── Add Sale ──────────────────────────────────────────────────────────────
async function initAddSale() {
  document.getElementById('addSaleForm').reset();
  document.getElementById('deliveryDate').value = new Date().toISOString().split('T')[0];
  document.getElementById('totalAmount').value = '';
  document.getElementById('pendingAmount').value = '';
  const customers = await CustomerDB.getActive();
  const sel = document.getElementById('customerSelect');
  sel.innerHTML = '<option value="">-- Select Customer --</option>' +
    customers.map(c=>`<option value="${c.id}" data-price="${c.pricePerCan||0}" data-name="${c.name}">${c.name}${c.phone?' ('+c.phone+')':''}</option>`).join('');
}

function onCustomerSelect() {
  const opt = document.getElementById('customerSelect').selectedOptions[0];
  if (opt?.dataset?.price) { document.getElementById('pricePerCan').value=opt.dataset.price; calcDeliveryTotal(); }
}

function calcDeliveryTotal() {
  const qty=parseFloat(document.getElementById('qty').value)||0;
  const price=parseFloat(document.getElementById('pricePerCan').value)||0;
  document.getElementById('totalAmount').value=qty*price;
  calcPending();
}

function calcPending() {
  const total=parseFloat(document.getElementById('totalAmount').value)||0;
  const received=parseFloat(document.getElementById('amountReceived').value)||0;
  document.getElementById('pendingAmount').value=Math.max(0,total-received);
}

function onPaymentTypeChange() {
  const pt=document.getElementById('paymentType').value;
  const total=parseFloat(document.getElementById('totalAmount').value)||0;
  document.getElementById('amountReceived').value=pt==='Credit'?0:total;
  calcPending();
}

async function submitSale(e) {
  e.preventDefault();
  const sel=document.getElementById('customerSelect');
  const customerId=sel.value;
  if (!customerId) { toast('Please select a customer','error'); return; }
  const delivery={
    customerId, customerName:sel.selectedOptions[0]?.dataset?.name||'Walk-in',
    date:document.getElementById('deliveryDate').value,
    quantity:parseFloat(document.getElementById('qty').value)||0,
    pricePerCan:parseFloat(document.getElementById('pricePerCan').value)||0,
    totalAmount:parseFloat(document.getElementById('totalAmount').value)||0,
    paymentType:document.getElementById('paymentType').value,
    amountReceived:parseFloat(document.getElementById('amountReceived').value)||0,
    pendingAmount:parseFloat(document.getElementById('pendingAmount').value)||0,
    notes:document.getElementById('deliveryNotes').value,
  };
  try {
    await DeliveryDB.add(delivery);
    toast('✅ Delivery saved!','success');
    document.getElementById('addSaleForm').reset();
    document.getElementById('deliveryDate').value=new Date().toISOString().split('T')[0];
    navigateTo('dashboard');
    triggerSync();
  } catch(err) { toast('Error: '+err.message,'error'); }
}

// ─── Customers ─────────────────────────────────────────────────────────────
async function loadCustomers(searchQ='') {
  let customers = searchQ ? await CustomerDB.search(searchQ) : await CustomerDB.getAll();
  customers.sort((a,b)=>(a.name||'').localeCompare(b.name||''));
  const el=document.getElementById('customer-list'); if(!el) return;
  if (!customers.length) {
    el.innerHTML=`<div class="empty-state"><div class="empty-icon">👤</div><p>${searchQ?'No customers found':'No customers yet'}</p>${!searchQ?'<button class="btn btn-primary" onclick="showAddCustomer()">+ Add Customer</button>':''}</div>`;
    return;
  }
  el.innerHTML=customers.map(c=>customerCardHTML(c)).join('');
}

function customerCardHTML(c) {
  const typeColors={daily:'#00c896',weekly:'#0066ff',monthly:'#ffc107'};
  const credit=c.creditBalance||0;
  return `<div class="customer-card" onclick="showCustomerDetail('${c.id}')">
    <div class="cc-avatar">${c.name?.[0]?.toUpperCase()||'?'}</div>
    <div class="cc-body">
      <div class="cc-name">${c.name}</div>
      <div class="cc-meta">${c.phone||''} ${c.address?'• '+c.address:''}</div>
      <div class="cc-tags">
        <span class="tag" style="background:${typeColors[c.type]||'#94a3b8'}22;color:${typeColors[c.type]||'#94a3b8'}">${c.type||'regular'}</span>
        <span class="tag" style="background:#ffffff11;color:#94a3b8">${c.canSize||'20L'} • ₹${c.pricePerCan||0}</span>
      </div>
    </div>
    <div class="cc-right">${credit>0?`<div class="cc-credit">₹${credit.toLocaleString('en-IN')}<br><small>Pending</small></div>`:'<div class="cc-active">✓</div>'}</div>
  </div>`;
}

function searchCustomers() {
  clearTimeout(APP.searchTimeout);
  APP.searchTimeout=setTimeout(()=>loadCustomers(document.getElementById('customerSearch').value),300);
}

function showAddCustomer() {
  APP.editingCustomer=null;
  document.getElementById('customerModalTitle').textContent='Add Customer';
  document.getElementById('customerForm').reset();
  showModal('customerModal');
}

async function showCustomerDetail(id) {
  const c=await CustomerDB.get(id); if(!c) return;
  APP.editingCustomer=c;
  document.getElementById('customerModalTitle').textContent='Edit Customer';
  document.getElementById('cName').value=c.name||'';
  document.getElementById('cPhone').value=c.phone||'';
  document.getElementById('cAddress').value=c.address||'';
  document.getElementById('cType').value=c.type||'daily';
  document.getElementById('cCanSize').value=c.canSize||'20L';
  document.getElementById('cPrice').value=c.pricePerCan||'';
  document.getElementById('cNotes').value=c.notes||'';
  showModal('customerModal');
}

async function saveCustomer(e) {
  e.preventDefault();
  const data={name:document.getElementById('cName').value.trim(),phone:document.getElementById('cPhone').value.trim(),address:document.getElementById('cAddress').value.trim(),type:document.getElementById('cType').value,canSize:document.getElementById('cCanSize').value,pricePerCan:parseFloat(document.getElementById('cPrice').value)||0,notes:document.getElementById('cNotes').value.trim(),status:'active'};
  if (!data.name) { toast('Name is required','error'); return; }
  try {
    if (APP.editingCustomer) { await CustomerDB.update({...APP.editingCustomer,...data}); toast('Updated!','success'); }
    else { await CustomerDB.add(data); toast('Customer added!','success'); }
    closeModal('customerModal'); loadCustomers(); triggerSync();
  } catch(err) { toast('Error: '+err.message,'error'); }
}

async function deleteCustomer() {
  if (!APP.editingCustomer||!confirm('Delete '+APP.editingCustomer.name+'?')) return;
  await CustomerDB.delete(APP.editingCustomer.id);
  closeModal('customerModal'); loadCustomers(); triggerSync(); toast('Deleted','info');
}

// ─── Credit ────────────────────────────────────────────────────────────────
async function loadCreditCustomers() {
  const customers=await CustomerDB.getCreditCustomers();
  const totalPending=customers.reduce((s,c)=>s+(c.creditBalance||0),0);
  document.getElementById('total-pending-badge').textContent='₹'+totalPending.toLocaleString('en-IN');
  const el=document.getElementById('credit-list');
  if (!customers.length) { el.innerHTML=`<div class="empty-state"><div class="empty-icon">🎉</div><p>No pending payments! All paid up.</p></div>`; return; }
  el.innerHTML=customers.map(c=>`
    <div class="credit-card">
      <div class="credit-avatar" style="background:${(c.creditBalance||0)>500?'#ff475722':'#ff6b3522'};color:${(c.creditBalance||0)>500?'#ff4757':'#ff6b35'}">${c.name?.[0]?.toUpperCase()||'?'}</div>
      <div class="credit-body">
        <div class="credit-name">${c.name}</div>
        <div class="credit-phone">${c.phone||''}</div>
        <div class="credit-amount">Owes <strong>₹${(c.creditBalance||0).toLocaleString('en-IN')}</strong></div>
      </div>
      <div class="credit-actions">
        <button class="btn btn-success btn-sm" onclick="showCollectPayment('${c.id}','${c.name}',${c.creditBalance||0})">Collect</button>
        <button class="btn btn-ghost btn-sm" onclick="showCreditHistory('${c.id}')">History</button>
      </div>
    </div>`).join('');
}

function showCollectPayment(customerId,name,balance) {
  document.getElementById('collectCustomerId').value=customerId;
  document.getElementById('collectCustomerName').textContent=name;
  document.getElementById('collectBalance').textContent='₹'+(balance||0).toLocaleString('en-IN');
  document.getElementById('collectAmount').value=balance;
  document.getElementById('collectDate').value=new Date().toISOString().split('T')[0];
  showModal('collectModal');
}

async function submitCollectPayment(e) {
  e.preventDefault();
  const customerId=document.getElementById('collectCustomerId').value;
  const amount=parseFloat(document.getElementById('collectAmount').value)||0;
  if (!amount) { toast('Enter amount','error'); return; }
  try {
    await PaymentDB.add({customerId,amount,paymentType:document.getElementById('collectPaymentType').value,date:document.getElementById('collectDate').value,notes:document.getElementById('collectNotes').value,type:'credit_collection'});
    closeModal('collectModal'); loadCreditCustomers();
    toast('✅ Payment of ₹'+amount+' collected!','success'); triggerSync();
  } catch(err) { toast('Error: '+err.message,'error'); }
}

async function showCreditHistory(customerId) {
  const [customer,deliveries,payments]=await Promise.all([CustomerDB.get(customerId),DeliveryDB.getByCustomer(customerId),PaymentDB.getByCustomer(customerId)]);
  const events=[
    ...deliveries.filter(d=>d.paymentType==='Credit'||d.pendingAmount>0).map(d=>({date:d.date,type:'delivery',amount:d.totalAmount,notes:`${d.quantity} cans`})),
    ...payments.map(p=>({date:p.date,type:'payment',amount:p.amount,notes:'Payment collected'}))
  ].sort((a,b)=>b.date.localeCompare(a.date));
  document.getElementById('creditHistoryContent').innerHTML=`
    <h3 style="margin-bottom:16px">${customer?.name||'Customer'}</h3>
    <div style="background:#1e2d4a;border-radius:12px;padding:14px;margin-bottom:16px;text-align:center">
      <div style="color:#94a3b8;font-size:12px">Total Pending</div>
      <div style="color:#ff6b35;font-size:24px;font-weight:700">₹${(customer?.creditBalance||0).toLocaleString('en-IN')}</div>
    </div>
    ${events.map(ev=>`<div style="display:flex;gap:12px;padding:10px 0;border-bottom:1px solid #1e2d4a">
      <div style="width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;background:${ev.type==='payment'?'#00c89622':'#ff6b3522'}">${ev.type==='payment'?'💵':'📦'}</div>
      <div style="flex:1"><div style="font-size:13px">${ev.notes}</div><div style="font-size:11px;color:#64748b">${ev.date}</div></div>
      <div style="font-weight:600;color:${ev.type==='payment'?'#00c896':'#ff6b35'}">${ev.type==='payment'?'+':'-'}₹${(ev.amount||0).toLocaleString('en-IN')}</div>
    </div>`).join('')||'<p style="color:#64748b;text-align:center;padding:20px">No history</p>'}`;
  showModal('creditHistoryModal');
}

// ─── Reports ───────────────────────────────────────────────────────────────
async function loadReports() { setTimeout(renderAllCharts, 200); }

// ─── History ───────────────────────────────────────────────────────────────
async function loadHistory(dateFilter) {
  const d=dateFilter||new Date().toISOString().split('T')[0];
  if (document.getElementById('historyDate')) document.getElementById('historyDate').value=d;
  const deliveries=await DeliveryDB.getByDate(d);
  document.getElementById('historyTotal').textContent='₹'+deliveries.reduce((s,x)=>s+x.totalAmount,0).toLocaleString('en-IN');
  document.getElementById('historyCans').textContent=deliveries.reduce((s,x)=>s+(x.quantity||0),0)+' cans';
  const el=document.getElementById('history-list');
  if (!deliveries.length) { el.innerHTML=`<div class="empty-state"><div class="empty-icon">📋</div><p>No deliveries on this date</p></div>`; return; }
  el.innerHTML=deliveries.sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'')).map(d=>`
    <div class="delivery-card" onclick="showDeliveryDetail('${d.id}')">
      <div class="dc-icon">💧</div>
      <div class="dc-body"><div class="dc-name">${d.customerName||'Customer'}</div><div class="dc-meta">${d.quantity} cans • ₹${d.pricePerCan}/can</div></div>
      <div class="dc-right">
        <div class="dc-amount">₹${(d.totalAmount||0).toLocaleString('en-IN')}</div>
        <div class="dc-type" style="background:${d.paymentType==='Cash'?'#00c89622':d.paymentType==='Credit'?'#ff6b3522':'#0066ff22'};color:${d.paymentType==='Cash'?'#00c896':d.paymentType==='Credit'?'#ff6b35':'#0066ff'}">${d.paymentType}</div>
      </div>
    </div>`).join('');
}

async function showDeliveryDetail(id) {
  const d=await DeliveryDB.get(id); if(!d) return;
  document.getElementById('deliveryDetailContent').innerHTML=`
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="detail-row"><span class="detail-label">Customer</span><span class="detail-value">${d.customerName||'—'}</span></div>
      <div class="detail-row"><span class="detail-label">Date</span><span class="detail-value">${d.date}</span></div>
      <div class="detail-row"><span class="detail-label">Quantity</span><span class="detail-value">${d.quantity} cans</span></div>
      <div class="detail-row"><span class="detail-label">Price/Can</span><span class="detail-value">₹${d.pricePerCan}</span></div>
      <div class="detail-row"><span class="detail-label">Total</span><span class="detail-value" style="color:#0066ff;font-weight:700;font-size:18px">₹${(d.totalAmount||0).toLocaleString('en-IN')}</span></div>
      <div class="detail-row"><span class="detail-label">Payment</span><span class="detail-value">${d.paymentType}</span></div>
      <div class="detail-row"><span class="detail-label">Received</span><span class="detail-value" style="color:#00c896">₹${(d.amountReceived||0).toLocaleString('en-IN')}</span></div>
      ${d.pendingAmount>0?`<div class="detail-row"><span class="detail-label">Pending</span><span class="detail-value" style="color:#ff6b35">₹${d.pendingAmount.toLocaleString('en-IN')}</span></div>`:''}
      ${d.notes?`<div class="detail-row"><span class="detail-label">Notes</span><span class="detail-value">${d.notes}</span></div>`:''}
    </div>
    <button class="btn btn-danger" style="width:100%;margin-top:20px" onclick="deleteDelivery('${d.id}')">🗑 Delete</button>`;
  showModal('deliveryDetailModal');
}

async function deleteDelivery(id) {
  if (!confirm('Delete this entry?')) return;
  await DeliveryDB.delete(id); closeModal('deliveryDetailModal'); loadHistory(); toast('Deleted','info'); triggerSync();
}

// ─── Settings ──────────────────────────────────────────────────────────────
async function loadSettings() {
  document.getElementById('settingBusinessName').value = APP.settings.businessName || '';
  document.getElementById('settingOwnerName').value    = APP.user?.name || '';
  document.getElementById('sheetsWebhookDisplay').value= APP.webhookUrl || '';
}

async function saveSettings() {
  const name=document.getElementById('settingBusinessName').value.trim();
  if (name) { APP.settings.businessName=name; await SettingsDB.set('businessName',name); }
  toast('Settings saved!','success');
}

async function saveSheetsWebhook() {
  const url=document.getElementById('sheetsWebhookDisplay')?.value?.trim();
  if (!url) { APP.webhookUrl=null; localStorage.removeItem('wb_webhook'); toast('Webhook cleared','info'); return; }
  if (!url.startsWith('https://script.google.com')) { toast('Paste a valid Apps Script URL','error'); return; }
  localStorage.setItem('wb_webhook',url); APP.webhookUrl=url;
  toast('Saved! Syncing…','success');
  showSyncBanner('Syncing…');
  await pushToSheets(); hideSyncBanner();
  toast('✅ Synced to Google Sheets!','success');
}

async function manualSync() {
  if (!APP.webhookUrl) { showSheetsSetupPrompt(); return; }
  showSyncBanner('Syncing all data…');
  await pushToSheets();
  await pullFromSheets();
  hideSyncBanner();
  toast('✅ Sync complete!','success');
}

// ─── Export ────────────────────────────────────────────────────────────────
async function exportCSV() {
  const [deliveries,customers]=await Promise.all([DeliveryDB.getAll(),CustomerDB.getAll()]);
  const cMap={}; customers.forEach(c=>{cMap[c.id]=c;});
  const headers=['Date','Customer Name','Phone','Address','Quantity','Price/Can','Total Amount','Payment Type','Amount Received','Pending Amount','Notes'];
  const rows=deliveries.sort((a,b)=>b.date.localeCompare(a.date)).map(d=>{
    const c=cMap[d.customerId]||{};
    return [d.date,d.customerName||'',c.phone||'',c.address||'',d.quantity||0,d.pricePerCan||0,d.totalAmount||0,d.paymentType||'',d.amountReceived||0,d.pendingAmount||0,d.notes||''];
  });
  const csv=[headers,...rows].map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob=new Blob([csv],{type:'text/csv'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a'); a.href=url; a.download=`WaterBiz_${new Date().toISOString().split('T')[0]}.csv`; a.click(); URL.revokeObjectURL(url);
  toast('📥 CSV downloaded!','success');
}

// ─── UI helpers ────────────────────────────────────────────────────────────
function showModal(id) { document.getElementById(id)?.classList.add('open'); document.getElementById('modalOverlay')?.classList.add('open'); document.body.style.overflow='hidden'; }
function closeModal(id) { document.getElementById(id)?.classList.remove('open'); document.getElementById('modalOverlay')?.classList.remove('open'); document.body.style.overflow=''; }
function closeDrawer() { document.getElementById('drawer')?.classList.remove('open'); document.getElementById('drawerOverlay')?.classList.remove('open'); }
function openDrawer() { document.getElementById('drawer')?.classList.add('open'); document.getElementById('drawerOverlay')?.classList.add('open'); }

function toast(msg,type='info') {
  const el=document.createElement('div'); el.className=`toast toast-${type}`; el.textContent=msg;
  document.getElementById('toastContainer').appendChild(el);
  setTimeout(()=>el.classList.add('visible'),10);
  setTimeout(()=>{el.classList.remove('visible');setTimeout(()=>el.remove(),300);},3200);
}

function generateId() { return Date.now().toString(36)+Math.random().toString(36).slice(2,8); }

window.addEventListener('online',  ()=>{ toast('Back online — syncing…','info'); pushToSheets(); });
window.addEventListener('offline', ()=>{ toast('Offline — data saved locally','info'); });

function scheduleNotifications() {
  if (!('Notification' in window)) return;
  if (Notification.permission==='default') Notification.requestPermission();
}

document.addEventListener('DOMContentLoaded', initApp);
