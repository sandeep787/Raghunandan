/* WaterBiz DB - IndexedDB Layer */
const DB_NAME = 'WaterBizDB';
const DB_VERSION = 1;

let db = null;

const STORES = {
  customers: { keyPath: 'id', indexes: ['name', 'phone', 'type', 'status'] },
  deliveries: { keyPath: 'id', indexes: ['customerId', 'date', 'paymentType', 'status'] },
  payments:   { keyPath: 'id', indexes: ['customerId', 'date'] },
  settings:   { keyPath: 'key' },
  syncQueue:  { keyPath: 'id', indexes: ['action', 'synced'] }
};

async function initDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => { db = req.result; resolve(db); };
    req.onupgradeneeded = (e) => {
      const d = e.target.result;
      Object.entries(STORES).forEach(([name, cfg]) => {
        if (!d.objectStoreNames.contains(name)) {
          const store = d.createObjectStore(name, { keyPath: cfg.keyPath });
          (cfg.indexes || []).forEach(idx => store.createIndex(idx, idx, { unique: false }));
        }
      });
    };
  });
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function tx(storeName, mode = 'readonly') {
  return db.transaction(storeName, mode).objectStore(storeName);
}

// ── Generic CRUD ──────────────────────────────────────────────────────────
async function dbAdd(store, data) {
  return new Promise((res, rej) => {
    const item = { ...data, id: data.id || generateId(), createdAt: data.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
    const req = tx(store, 'readwrite').add(item);
    req.onsuccess = () => res(item);
    req.onerror = () => rej(req.error);
  });
}

async function dbPut(store, data) {
  return new Promise((res, rej) => {
    const item = { ...data, updatedAt: new Date().toISOString() };
    const req = tx(store, 'readwrite').put(item);
    req.onsuccess = () => res(item);
    req.onerror = () => rej(req.error);
  });
}

async function dbGet(store, id) {
  return new Promise((res, rej) => {
    const req = tx(store).get(id);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

async function dbGetAll(store) {
  return new Promise((res, rej) => {
    const req = tx(store).getAll();
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

async function dbDelete(store, id) {
  return new Promise((res, rej) => {
    const req = tx(store, 'readwrite').delete(id);
    req.onsuccess = () => res(true);
    req.onerror = () => rej(req.error);
  });
}

async function dbGetByIndex(store, indexName, value) {
  return new Promise((res, rej) => {
    const results = [];
    const req = tx(store).index(indexName).openCursor(IDBKeyRange.only(value));
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) { results.push(cursor.value); cursor.continue(); }
      else res(results);
    };
    req.onerror = () => rej(req.error);
  });
}

// ── Customer API ──────────────────────────────────────────────────────────
const CustomerDB = {
  add: (data) => dbAdd('customers', { ...data, creditBalance: data.creditBalance || 0, status: 'active', totalDeliveries: 0, totalRevenue: 0 }),
  update: (data) => dbPut('customers', data),
  get: (id) => dbGet('customers', id),
  getAll: () => dbGetAll('customers'),
  delete: (id) => dbDelete('customers', id),
  getActive: async () => {
    const all = await dbGetAll('customers');
    return all.filter(c => c.status === 'active');
  },
  getCreditCustomers: async () => {
    const all = await dbGetAll('customers');
    return all.filter(c => (c.creditBalance || 0) > 0).sort((a,b) => b.creditBalance - a.creditBalance);
  },
  search: async (q) => {
    const all = await dbGetAll('customers');
    const ql = q.toLowerCase();
    return all.filter(c => c.name?.toLowerCase().includes(ql) || c.phone?.includes(q) || c.address?.toLowerCase().includes(ql));
  }
};

// ── Delivery API ──────────────────────────────────────────────────────────
const DeliveryDB = {
  add: async (data) => {
    const delivery = await dbAdd('deliveries', {
      ...data,
      status: 'completed',
      totalAmount: (data.quantity || 0) * (data.pricePerCan || 0),
    });
    // Update customer credit balance
    const customer = await CustomerDB.get(data.customerId);
    if (customer) {
      const pending = Math.max(0, delivery.totalAmount - (delivery.amountReceived || 0));
      await CustomerDB.update({
        ...customer,
        creditBalance: (customer.creditBalance || 0) + pending,
        totalDeliveries: (customer.totalDeliveries || 0) + (data.quantity || 0),
        totalRevenue: (customer.totalRevenue || 0) + delivery.totalAmount,
        lastDelivery: delivery.date
      });
    }
    return delivery;
  },
  update: (data) => dbPut('deliveries', data),
  get: (id) => dbGet('deliveries', id),
  getAll: () => dbGetAll('deliveries'),
  getByDate: async (dateStr) => {
    const all = await dbGetAll('deliveries');
    return all.filter(d => d.date?.startsWith(dateStr));
  },
  getByCustomer: (id) => dbGetByIndex('deliveries', 'customerId', id),
  getDateRange: async (from, to) => {
    const all = await dbGetAll('deliveries');
    return all.filter(d => d.date >= from && d.date <= to);
  },
  delete: (id) => dbDelete('deliveries', id)
};

// ── Payment API ────────────────────────────────────────────────────────────
const PaymentDB = {
  add: async (data) => {
    const payment = await dbAdd('payments', data);
    const customer = await CustomerDB.get(data.customerId);
    if (customer) {
      await CustomerDB.update({
        ...customer,
        creditBalance: Math.max(0, (customer.creditBalance || 0) - (data.amount || 0))
      });
    }
    return payment;
  },
  getByCustomer: (id) => dbGetByIndex('payments', 'customerId', id),
  getAll: () => dbGetAll('payments')
};

// ── Settings API ───────────────────────────────────────────────────────────
const SettingsDB = {
  get: (key) => dbGet('settings', key),
  set: (key, value) => dbPut('settings', { key, value }),
  getAll: async () => {
    const all = await dbGetAll('settings');
    const obj = {};
    all.forEach(s => { obj[s.key] = s.value; });
    return obj;
  }
};
