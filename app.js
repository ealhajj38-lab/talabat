
"use strict";

/* =====================================
   طلبات - نظام الطلبات والتوصيل
   دخول بالاسم - دون مدير أو أرصدة
===================================== */

const $ = id => document.getElementById(id);

const CONFIG = window.APP_CONFIG || {};
const supabaseUrl = CONFIG.SUPABASE_URL;
const supabaseKey = CONFIG.SUPABASE_KEY;
const bucket = CONFIG.STORAGE_BUCKET || "invoice-images";

let sb = null;
let person = null;
let currentTab = "available";
let completingOrderId = null;
let loading = false;

const PERSON_KEY = "talabat_person";

function toast(message) {
  const el = $("toast");
  if (!el) return;

  el.textContent = message;
  el.classList.remove("hidden");

  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    el.classList.add("hidden");
  }, 3500);
}

function setBusy(button, busy, text) {
  if (!button) return;

  if (busy) {
    button.dataset.oldText = button.textContent;
    button.disabled = true;
    if (text) button.textContent = text;
  } else {
    button.disabled = false;
    if (button.dataset.oldText) {
      button.textContent = button.dataset.oldText;
      delete button.dataset.oldText;
    }
  }
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function formatAmount(value) {
  return Number(value || 0).toLocaleString("ar-SA", {
    maximumFractionDigits: 2
  });
}

function formatDate(value) {
  if (!value) return "غير محدد";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "غير محدد";

  return date.toLocaleString("ar-SA");
}

function showLogin() {
  $("loginView").classList.remove("hidden");
  $("appView").classList.add("hidden");
  $("logoutBtn").classList.add("hidden");
}

function showApp() {
  $("loginView").classList.add("hidden");
  $("appView").classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");
  $("currentName").textContent = person.name;
}

function getPerson() {
  try {
    const saved = localStorage.getItem(PERSON_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

function savePerson(name) {
  person = {
    id: crypto.randomUUID(),
    name: name.trim()
  };

  localStorage.setItem(PERSON_KEY, JSON.stringify(person));
}

function switchTab(tab) {
  currentTab = tab;

  document.querySelectorAll(".tab").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });

  $("availableTab").classList.toggle("hidden", tab !== "available");
  $("pendingTab").classList.toggle("hidden", tab !== "pending");
  $("completedTab").classList.toggle("hidden", tab !== "completed");

  loadAll();
}

function showEmpty(container, message) {
  container.innerHTML = `
    <div class="empty-state">
      <p>${escapeHTML(message)}</p>
    </div>
  `;
}

function orderCard(order, type) {
  const customer = escapeHTML(order.customer_name);
  const phone = escapeHTML(order.phone || "لا يوجد");
  const details = escapeHTML(order.details);
  const address = escapeHTML(order.address);
  const amount = formatAmount(order.amount);
  const creator = escapeHTML(order.created_by_name || "غير معروف");
  const claimant = escapeHTML(order.claimed_name || "غير مستلم");
  const completer = escapeHTML(order.completed_by_name || "غير محدد");

  let actions = "";

  if (type === "available") {
    actions = `
      <button class="primary full claim-btn" data-id="${escapeHTML(order.id)}">
        استلام الطلب
      </button>
    `;
  } else if (type === "pending") {
    actions = `
      <button class="primary full complete-btn" data-id="${escapeHTML(order.id)}">
        إكمال الطلب
      </button>
    `;
  }

  let payment = "";

  if (type === "completed") {
    const method = order.payment_method === "cash"
      ? "نقدي"
      : order.payment_method === "transfer"
        ? "تحويل"
        : "غير محدد";

    payment = `
      <p><b>طريقة الدفع:</b> ${method}</p>
      <p><b>أكمل الطلب:</b> ${completer}</p>
      <p><b>تاريخ الإكمال:</b> ${formatDate(order.completed_at)}</p>
    `;
  }

  const image = order.invoice_url
    ? `<a class="invoice-link" href="${escapeHTML(order.invoice_url)}" target="_blank" rel="noopener">عرض صورة الفاتورة</a>`
    : "";

  return `
    <article class="order-card">
      <div class="order-card-head">
        <h3>${customer}</h3>
        <span class="order-amount">${amount}</span>
      </div>

      <p><b>رقم التواصل:</b> ${phone}</p>
      <p><b>تفاصيل الطلب:</b> ${details}</p>
      <p><b>العنوان:</b> ${address}</p>
      <p><b>أنشأ الطلب:</b> ${creator}</p>
      <p><b>تاريخ الطلب:</b> ${formatDate(order.created_at)}</p>

      ${type !== "available" ? `<p><b>استلم الطلب:</b> ${claimant}</p>` : ""}

      ${payment}
      ${image}
      ${actions}
    </article>
  `;
}

async function fetchOrders() {
  const { data, error } = await sb
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data || [];
}

async function loadAll() {
  if (!sb || !person || loading) return;

  loading = true;

  try {
    const orders = await fetchOrders();

    const available = orders.filter(order =>
      order.status === "available" && !order.claimed_by
    );

    const pending = orders.filter(order =>
      order.status === "pending" &&
      order.claimed_by === person.id
    );

    const completed = orders.filter(order =>
      order.status === "completed"
    );

    renderList("availableList", available, "available", "لا توجد طلبات متاحة حاليًا.");
    renderList("pendingList", pending, "pending", "ليس لديك طلبات قيد الانتظار.");
    renderList("completedList", completed, "completed", "لا توجد طلبات مكتملة حتى الآن.");

  } catch (error) {
    console.error(error);
    toast("تعذر تحميل الطلبات: " + (error.message || "خطأ في الاتصال"));
  } finally {
    loading = false;
  }
}

function renderList(containerId, orders, type, emptyMessage) {
  const container = $(containerId);

  if (!orders.length) {
    showEmpty(container, emptyMessage);
    return;
  }

  container.innerHTML = orders
    .map(order => orderCard(order, type))
    .join("");

  if (type === "available") {
    container.querySelectorAll(".claim-btn").forEach(button => {
      button.addEventListener("click", () => claimOrder(button.dataset.id, button));
    });
  }

  if (type === "pending") {
    container.querySelectorAll(".complete-btn").forEach(button => {
      button.addEventListener("click", () => openPaymentDialog(button.dataset.id));
    });
  }
}

/* =====================================
   إضافة طلب
===================================== */

async function uploadInvoice(file) {
  if (!file) return null;

  if (!file.type.startsWith("image/")) {
    throw new Error("يجب اختيار صورة.");
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error("حجم الصورة يجب ألا يتجاوز 5 ميجابايت.");
  }

  const extension = file.name.split(".").pop().toLowerCase();
  const path = `orders/${crypto.randomUUID()}.${extension}`;

  const { error } = await sb.storage
    .from(bucket)
    .upload(path, file, {
      cacheControl: "3600",
      upsert: false
    });

  if (error) throw error;

  const { data } = sb.storage
    .from(bucket)
    .getPublicUrl(path);

  return data.publicUrl;
}

async function createOrder(event) {
  event.preventDefault();

  const form = $("orderForm");
  const button = form.querySelector('[type="submit"]');

  const customer = $("customer").value.trim();
  const phone = $("phone").value.trim();
  const details = $("details").value.trim();
  const address = $("address").value.trim();
  const amount = Number($("amount").value);
  const file = $("invoice").files[0];

  if (!customer || !details || !address || !Number.isFinite(amount) || amount < 0) {
    toast("يرجى تعبئة بيانات الطلب بشكل صحيح.");
    return;
  }

  setBusy(button, true, "جارٍ حفظ الطلب...");

  try {
    const invoiceUrl = await uploadInvoice(file);

    const newOrder = {
      customer_name: customer,
      phone: phone || null,
      details,
      address,
      amount,
      invoice_url: invoiceUrl,
      status: "available",
      claimed_by: null,
      claimed_name: null,
      created_by_id: person.id,
      created_by_name: person.name,
      completed_by_id: null,
      completed_by_name: null,
      completed_at: null,
      payment_status: "cod",
      payment_method: null
    };

    const { error } = await sb
      .from("orders")
      .insert(newOrder);

    if (error) throw error;

    form.reset();
    $("orderDialog").close();

    toast("تم نشر الطلب بنجاح.");
    switchTab("available");

  } catch (error) {
    console.error(error);
    toast("تعذر حفظ الطلب: " + (error.message || "خطأ غير معروف"));
  } finally {
    setBusy(button, false);
  }
}

/* =====================================
   استلام الطلب
===================================== */

async function claimOrder(orderId, button) {
  if (!confirm("هل تريد استلام هذا الطلب؟")) return;

  setBusy(button, true, "جارٍ الاستلام...");

  try {
    const { data, error } = await sb
      .from("orders")
      .update({
        status: "pending",
        claimed_by: person.id,
        claimed_name: person.name
      })
      .eq("id", orderId)
      .eq("status", "available")
      .is("claimed_by", null)
      .select();

    if (error) throw error;

    if (!data || data.length === 0) {
      toast("تم استلام الطلب من مستخدم آخر.");
      await loadAll();
      return;
    }

    toast("تم استلام الطلب بنجاح.");
    switchTab("pending");

  } catch (error) {
    console.error(error);
    toast("تعذر استلام الطلب: " + (error.message || "خطأ"));
  } finally {
    setBusy(button, false);
  }
}

/* =====================================
   إكمال الطلب واختيار الدفع
===================================== */

function openPaymentDialog(orderId) {
  completingOrderId = orderId;

  $("paymentForm").reset();
  $("paymentDialog").showModal();
}

async function completeOrder(event) {
  event.preventDefault();

  if (!completingOrderId) {
    toast("لم يتم تحديد الطلب.");
    return;
  }

  const selected = document.querySelector(
    'input[name="paymentMethod"]:checked'
  );

  if (!selected) {
    toast("اختر طريقة الدفع.");
    return;
  }

  const button = $("paymentForm").querySelector('[type="submit"]');
  setBusy(button, true, "جارٍ إكمال الطلب...");

  try {
    const { data, error } = await sb
      .from("orders")
      .update({
        status: "completed",
        payment_status: "paid",
        payment_method: selected.value,
        completed_by_id: person.id,
        completed_by_name: person.name,
        completed_at: new Date().toISOString()
      })
      .eq("id", completingOrderId)
      .eq("status", "pending")
      .eq("claimed_by", person.id)
      .select();

    if (error) throw error;

    if (!data || data.length === 0) {
      toast("لم يتم إكمال الطلب. ربما تغيرت حالته.");
      return;
    }

    completingOrderId = null;
    $("paymentDialog").close();

    toast("تم إكمال الطلب وتسجيل طريقة الدفع.");
    switchTab("completed");

  } catch (error) {
    console.error(error);
    toast("تعذر إكمال الطلب: " + (error.message || "خطأ"));
  } finally {
    setBusy(button, false);
  }
}

/* =====================================
   تشغيل التطبيق
===================================== */

function initSupabase() {
  if (!supabaseUrl || !supabaseKey) {
    toast("إعدادات الاتصال غير مكتملة في config.js");
    return false;
  }

  if (!window.supabase) {
    toast("تعذر تحميل مكتبة الاتصال.");
    return false;
  }

  sb = window.supabase.createClient(supabaseUrl, supabaseKey);
  return true;
}

function login() {
  const name = $("userName").value.trim();

  if (name.length < 2) {
    toast("اكتب اسمًا صحيحًا لا يقل عن حرفين.");
    return;
  }

  savePerson(name);
  showApp();
  switchTab("available");
}

function logout() {
  if (!confirm("هل تريد تغيير اسم المستخدم؟")) return;

  localStorage.removeItem(PERSON_KEY);
  person = null;
  showLogin();
}

function bindEvents() {
  $("loginBtn").addEventListener("click", login);

  $("userName").addEventListener("keydown", event => {
    if (event.key === "Enter") login();
  });

  $("logoutBtn").addEventListener("click", logout);

  $("newOrderBtn").addEventListener("click", () => {
    $("orderForm").reset();
    $("orderDialog").showModal();
  });

  $("orderForm").addEventListener("submit", createOrder);
  $("paymentForm").addEventListener("submit", completeOrder);

  $("refreshBtn").addEventListener("click", loadAll);

  $("closePaymentBtn").addEventListener("click", () => {
    completingOrderId = null;
    $("paymentDialog").close();
  });

  document.querySelectorAll(".closeDialog").forEach(button => {
    button.addEventListener("click", () => $("orderDialog").close());
  });

  document.querySelectorAll(".tab").forEach(button => {
    button.addEventListener("click", () => {
      switchTab(button.dataset.tab);
    });
  });
}

function startApp() {
  bindEvents();

  if (!initSupabase()) return;

  person = getPerson();

  if (person && person.id && person.name) {
    showApp();
    switchTab("available");
  } else {
    showLogin();
  }

  // تحديث دوري للطلبات
  setInterval(() => {
    if (person && !document.hidden) loadAll();
  }, 20000);

  // تحديث عند العودة للتطبيق
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && person) loadAll();
  });

  // دعم التثبيت كتطبيق
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(console.error);
  }
}

document.addEventListener("DOMContentLoaded", startApp);
