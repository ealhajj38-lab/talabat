
"use strict";

const $ = id => document.getElementById(id);

let sb = null;
let user = null;
let profile = null;
let orders = [];
let staff = [];
let invoiceData = null;
let toastTimer = null;
let authListenerReady = false;

const statuses = [
  "جديد",
  "قيد التجهيز",
  "قيد التغليف",
  "في الطريق",
  "تم التسليم",
  "مؤجل",
  "ملغي"
];

/* =====================================
   الرسائل والأدوات المساعدة
===================================== */

function toast(message) {
  const el = $("toast");
  if (!el) return;

  el.textContent = message;
  el.style.display = "block";

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    el.style.display = "none";
  }, 7000);
}

function showConnectionMessage(message) {
  const el = $("connectionState");
  if (el) el.textContent = message;
}

function errorDetails(error) {
  if (!error) return "خطأ غير معروف";

  return [
    error.message,
    error.code ? "Code: " + error.code : "",
    error.details ? "Details: " + error.details : "",
    error.hint ? "Hint: " + error.hint : ""
  ].filter(Boolean).join(" | ");
}

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function money(value) {
  return (Number(value) || 0).toLocaleString("ar-SA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }) + " ر.س";
}

function isAdmin() {
  return profile?.role === "admin";
}

function showLogin() {
  if ($("login")) $("login").hidden = false;
  if ($("mainUI")) $("mainUI").hidden = true;
}

function showApp() {
  if (!profile || !user) {
    showLogin();
    return;
  }

  $("login").hidden = true;
  $("mainUI").hidden = false;

  $("who").textContent =
    profile?.name || user?.email || "مستخدم";

  switchTab("dashboard");
  loadAll();
}

function switchTab(tab) {
  document.querySelectorAll(".view").forEach(view => {
    view.hidden = view.id !== tab;
  });

  document.querySelectorAll(".tabs button").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.tab === tab
    );
  });

  if (tab === "orders") renderOrders();
  if (tab === "balances") loadBalances();
  if (tab === "staff") renderStaff();
}

document.querySelectorAll("[data-tab]").forEach(button => {
  button.onclick = () => switchTab(button.dataset.tab);
});


/* =====================================
   الاتصال بقاعدة بيانات Supabase
===================================== */

async function init() {
  const config = window.TALABAT_CONFIG;
  const library = window.supabase;

  if (!config) {
    showLogin();

    showConnectionMessage(
      "لم يتم تحميل config.js. تحقق من وجود الملف في جذر الموقع."
    );

    toast("تعذر تحميل ملف config.js");
    return;
  }

  if (
    !config.SUPABASE_URL ||
    !config.SUPABASE_ANON_KEY ||
    !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(
      config.SUPABASE_URL
    )
  ) {
    showLogin();

    showConnectionMessage(
      "بيانات Supabase غير مكتملة أو رابط المشروع غير صحيح."
    );

    toast("تحقق من بيانات config.js");
    return;
  }

  if (
    !library ||
    typeof library.createClient !== "function"
  ) {
    showLogin();

    showConnectionMessage(
      "لم يتم تحميل مكتبة Supabase. تحقق من اتصال الإنترنت."
    );

    toast("مكتبة Supabase لم يتم تحميلها");
    return;
  }

  try {
    sb = library.createClient(
      config.SUPABASE_URL,
      config.SUPABASE_ANON_KEY
    );

    showConnectionMessage("جارٍ التحقق من جلسة الدخول...");

    const { data, error } = await sb.auth.getSession();

    if (error) throw error;

    if (data?.session?.user) {
      user = data.session.user;

      await loadProfile();

      if (user && profile) {
        showApp();
      } else {
        showLogin();
      }
    } else {
      user = null;
      profile = null;
      showLogin();

      showConnectionMessage(
        "تم الاتصال بـ Supabase. أدخل بيانات تسجيل الدخول."
      );
    }

    if (!authListenerReady) {
      authListenerReady = true;

      sb.auth.onAuthStateChange((event, session) => {

        setTimeout(async () => {
          try {
            if (session?.user) {
              user = session.user;

              await loadProfile();

              if (profile) {
                showApp();
              } else {
                showLogin();
              }

            } else {
              user = null;
              profile = null;
              orders = [];
              staff = [];

              showLogin();

              showConnectionMessage(
                "تم تسجيل الخروج. يمكنك تسجيل الدخول مجدداً."
              );
            }

          } catch (error) {
            console.error("Auth state error:", error);

            showConnectionMessage(
              "تعذر تحديث حالة تسجيل الدخول: " +
              errorDetails(error)
            );

            toast("تعذر تحديث حالة تسجيل الدخول");
          }
        }, 0);

      });
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("./sw.js")
        .catch(error => {
          console.warn(
            "Service worker registration failed:",
            error
          );
        });
    }

  } catch (error) {
    console.error("Initialization error:", error);

    sb = null;
    showLogin();

    showConnectionMessage(
      "فشل الاتصال بـ Supabase: " +
      errorDetails(error)
    );

    toast("فشل الاتصال: " + error.message);
  }
}


/* =====================================
   تحميل ملف المستخدم
===================================== */

async function loadProfile() {
  if (!sb || !user) {
    profile = null;

    showConnectionMessage(
      "لا توجد جلسة مستخدم نشطة."
    );

    return null;
  }

  try {
    // التحقق من المستخدم الفعلي في جلسة Supabase
    const { data: authData, error: authError } =
      await sb.auth.getUser();

    if (authError) throw authError;

    const authUser = authData?.user;

    if (!authUser) {
      throw new Error(
        "لم يتم العثور على مستخدم في جلسة الدخول."
      );
    }

    user = authUser;

    console.log("Authenticated user:", {
      id: user.id,
      email: user.email
    });

    showConnectionMessage(
      "تم التحقق من الحساب. جارٍ تحميل ملف المستخدم..."
    );

    // تحميل ملف المستخدم من profiles
    const { data, error } = await sb
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      profile = null;

      const message =
        "الحساب مسجل بنجاح، لكن لم يتم العثور على صف مطابق في profiles. " +
        "معرّف المستخدم: " + user.id +
        " | البريد: " + (user.email || "");

      showConnectionMessage(message);
      console.error(message);

      return null;
    }

    if (data.active === false) {
      profile = null;

      showConnectionMessage(
        "الحساب موجود في profiles لكنه معطل. تواصل مع المدير."
      );

      return null;
    }

    profile = data;

    showConnectionMessage(
      "تم تحميل ملف المستخدم بنجاح: " +
      (profile.name || profile.email || "")
    );

    console.log("Loaded profile:", profile);

    return profile;

  } catch (error) {
    profile = null;

    const details = errorDetails(error);

    showConnectionMessage(
      "تعذر تحميل ملف المستخدم: " + details +
      " | UID: " + (user?.id || "غير متوفر")
    );

    console.error("Profile loading error:", error);

    return null;
  }
}


/* =====================================
   تسجيل الدخول والخروج
===================================== */

$("loginBtn").onclick = async () => {

  if (!sb) {
    toast(
      "الاتصال غير جاهز. راجع حالة الاتصال."
    );
    return;
  }

  const email = $("email").value.trim();
  const password = $("password").value;

  if (!email || !password) {
    toast("أدخل البريد الإلكتروني وكلمة المرور");
    return;
  }

  const button = $("loginBtn");
  button.disabled = true;

  showConnectionMessage("جارٍ تسجيل الدخول...");

  try {
    const { data, error } =
      await sb.auth.signInWithPassword({
        email,
        password
      });

    if (error) throw error;

    user = data.user || data.session?.user || null;

    if (!user) {
      throw new Error(
        "تم تنفيذ تسجيل الدخول لكن لم يتم استلام بيانات المستخدم."
      );
    }

    const loadedProfile = await loadProfile();

    if (loadedProfile) {
      showApp();

      toast("تم تسجيل الدخول بنجاح");

    } else {
      // لا نسجل خروج المستخدم تلقائياً.
      // نحتفظ بالجلسة لعرض الخطأ الحقيقي وتشخيصه.
      showLogin();

      toast(
        "تم تسجيل الدخول، لكن تعذر تحميل ملف المستخدم. راجع رسالة الاتصال."
      );
    }

  } catch (error) {
    console.error("Login error:", error);

    showConnectionMessage(
      "فشل تسجيل الدخول: " + errorDetails(error)
    );

    toast(error.message || "تعذر تسجيل الدخول");

  } finally {
    button.disabled = false;
  }
};

$("logoutBtn").onclick = async () => {
  if (!sb) return;

  try {
    const { error } = await sb.auth.signOut();

    if (error) throw error;

    user = null;
    profile = null;
    orders = [];
    staff = [];

    showLogin();

    showConnectionMessage(
      "تم تسجيل الخروج بنجاح."
    );

  } catch (error) {
    toast("تعذر تسجيل الخروج: " + error.message);
  }
};

$("refreshBtn").onclick = () => loadAll();


/* =====================================
   صور الفواتير
===================================== */

const invoiceImageInput = $("invoiceImage");
if (invoiceImageInput) invoiceImageInput.onchange = event => {

  const file = event.target.files?.[0];

  if (!file) return;

  if (file.size > 5 * 1024 * 1024) {
    toast("حجم الصورة يجب ألا يتجاوز 5 ميجابايت");

    event.target.value = "";
    return;
  }

  invoiceData = file;

  const imagePreview = $("imagePreview");
  if (imagePreview) {
    imagePreview.innerHTML =
      `<img src="${URL.createObjectURL(file)}"
        alt="معاينة الفاتورة">`;
  }
};

async function uploadInvoice(file, id) {

  if (!file) return null;

  const path =
    `orders/${id}/${Date.now()}-${file.name.replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    )}`;

  const { error } = await sb
    .storage
    .from("invoice-images")
    .upload(path, file, {
      upsert: false
    });

  if (error) throw error;

  return path;
}


/* =====================================
   إضافة طلب جديد
===================================== */

$("orderForm").onsubmit = async event => {

  event.preventDefault();

  if (!user || !sb) {
    toast("سجّل الدخول أولاً");
    return;
  }

  try {

    const row = {
      customer_name: $("customer").value.trim(),
      phone: $("phone").value.trim(),
      address: $("address").value.trim(),
      amount: Number($("amount").value),
      payment_status: $("payStatus").value,
      notes: $("notes").value.trim(),
      status: "جديد",
      created_by: user.id
    };

    const { data, error } = await sb
      .from("orders")
      .insert(row)
      .select()
      .single();

    if (error) throw error;

    if (invoiceData) {

      const path = await uploadInvoice(
        invoiceData,
        data.id
      );

      const { error: updateError } = await sb
        .from("orders")
        .update({ invoice_path: path })
        .eq("id", data.id);

      if (updateError) throw updateError;
    }

    event.target.reset();

    invoiceData = null;

    $("imagePreview").innerHTML = "";

    toast("تم نشر الطلب");

    await loadAll();

    switchTab("orders");

  } catch (error) {

    toast(
      "تعذر حفظ الطلب: " + error.message
    );
  }
};


/* =====================================
   تحميل الطلبات والموظفين
===================================== */

async function loadAll() {

  if (!sb || !profile || !user) return;

  let query = sb
    .from("orders")
    .select("*")
    .order("created_at", {
      ascending: false
    });

  if (!isAdmin()) {
    query = query.or(
      `assigned_to.eq.${user.id},assigned_to.is.null`
    );
  }

  const { data, error } = await query;

  if (error) {
    toast(error.message);
    return;
  }

  orders = data || [];

  const {
    data: staffData,
    error: staffError
  } = await sb
    .from("profiles")
    .select("id,name,email,role,active")
    .order("name");

  if (!staffError) {
    staff = staffData || [];
  } else {
    console.warn("Staff loading error:", staffError);
  }

  renderStats();
  renderOrders();
  renderRecent();
  fillStaffSelects();
}


/* =====================================
   إحصائيات الصفحة الرئيسية
===================================== */

function renderStats() {

  const total = orders.length;

  const open = orders.filter(order =>
    !["تم التسليم", "ملغي"].includes(order.status)
  ).length;

  const done = orders.filter(order =>
    order.status === "تم التسليم"
  ).length;

  const late = orders.filter(order =>
    order.status === "مؤجل"
  ).length;

  $("stats").innerHTML = [
    ["كل الطلبات", total],
    ["قيد العمل", open],
    ["تم التسليم", done],
    ["مؤجل", late]
  ].map(([label, count]) => `
    <div class="stat">
      <span>${label}</span>
      <b>${count}</b>
    </div>
  `).join("");
}


/* =====================================
   بطاقة الطلب
===================================== */

function orderCard(order) {

  const owner =
    staff.find(person =>
      person.id === order.assigned_to
    )?.name || "لم يستلمه موظف";

  const canClaim =
    !order.assigned_to &&
    order.status !== "تم التسليم" &&
    order.status !== "ملغي";

  const canEdit =
    isAdmin() ||
    order.assigned_to === user?.id;

  return `
    <article class="order">

      <h3>
        طلب #${esc(order.order_no || order.id.slice(0, 8))}
        — ${esc(order.customer_name)}
      </h3>

      <span class="pill ${
        order.status === "جديد"
          ? "new"
          : order.status === "تم التسليم"
            ? "done"
            : ""
      }">
        ${esc(order.status)}
      </span>

      <div class="meta">

        📞 ${esc(order.phone)}<br>

        📍 ${esc(order.address)}<br>

        💵 ${money(order.amount)}
        — ${esc(order.payment_status)}<br>

        👤 ${esc(owner)}<br>

        🗓 ${new Date(order.created_at).toLocaleString("ar-SA")}<br>

        📝 ${esc(order.notes || "لا توجد ملاحظات")}

      </div>

      ${
        order.invoice_path
          ? `<button class="secondary"
              onclick="viewInvoice('${order.id}')">
              عرض صورة الفاتورة
            </button>`
          : ""
      }

      <div class="actions">

        ${
          canClaim
            ? `<button onclick="claimOrder('${order.id}')">
                استلام الطلب
              </button>`
            : ""
        }

        ${
          canEdit &&
          order.status !== "تم التسليم" &&
          order.status !== "ملغي"
            ? `
              <button onclick="nextStatus('${order.id}')">
                تغيير الحالة
              </button>

              <button onclick="addNote('${order.id}')">
                إضافة ملاحظة
              </button>
            `
            : ""
        }

        ${
          canEdit &&
          order.status !== "تم التسليم"
            ? `<button class="warn"
                onclick="deliver('${order.id}')">
                تأكيد التسليم والتحصيل
              </button>`
            : ""
        }

        ${
          isAdmin()
            ? `
              <button onclick="reassign('${order.id}')">
                إعادة إسناد
              </button>

              <button class="stop"
                onclick="cancelOrder('${order.id}')">
                إلغاء الطلب
              </button>
            `
            : ""
        }

      </div>

    </article>
  `;
}


/* =====================================
   عرض الطلبات والبحث
===================================== */

function renderOrders() {

  const term =
    ($("search")?.value || "").toLowerCase();

  const status =
    $("statusFilter")?.value || "";

  const employee =
    $("employeeFilter")?.value || "";

  const list = orders.filter(order => {

    return (
      (!status || order.status === status) &&
      (!employee || order.assigned_to === employee) &&
      [
        order.customer_name,
        order.phone,
        order.id,
        order.order_no
      ].join(" ").toLowerCase().includes(term)
    );

  });

  $("ordersList").innerHTML =
    list.map(orderCard).join("") ||
    "<div class=panel>لا توجد طلبات مطابقة.</div>";
}

$("search").oninput = renderOrders;
$("statusFilter").onchange = renderOrders;
$("employeeFilter").onchange = renderOrders;

function renderRecent() {

  $("recent").innerHTML =
    orders.slice(0, 5).map(orderCard).join("") ||
    "لا توجد طلبات بعد";
}


/* =====================================
   استلام الطلب
===================================== */

async function claimOrder(id) {

  const order = orders.find(item =>
    item.id === id
  );

  if (!order || order.assigned_to) {
    toast("تم استلام الطلب بالفعل");
    return;
  }

  const { data, error } = await sb
    .from("orders")
    .update({
      assigned_to: user.id,
      status: "قيد التجهيز"
    })
    .eq("id", id)
    .is("assigned_to", null)
    .select();

  if (error) {
    toast(error.message);

  } else if (!data?.length) {

    toast("سبق لموظف آخر استلام الطلب");

  } else {

    await audit(id, "استلام الطلب");

    toast("تم استلام الطلب");

    await loadAll();
  }
}


/* =====================================
   تغيير حالة الطلب
===================================== */

async function nextStatus(id) {

  const order = orders.find(item =>
    item.id === id
  );

  if (!order) return;

  let next;

  if (order.status === "جديد") {
    next = "قيد التجهيز";

  } else if (order.status === "قيد التجهيز") {
    next = "قيد التغليف";

  } else if (order.status === "قيد التغليف") {
    next = "في الطريق";

  } else {

    toast("استخدم تأكيد التسليم لإكمال الطلب");
    return;
  }

  const { error } = await sb
    .from("orders")
    .update({ status: next })
    .eq("id", id);

  if (error) {

    toast(error.message);

  } else {

    await audit(
      id,
      "تغيير الحالة إلى " + next
    );

    await loadAll();
  }
}


/* =====================================
   إضافة ملاحظة
===================================== */

async function addNote(id) {

  const note = prompt("اكتب ملاحظة للطلب:");

  if (!note) return;

  const order = orders.find(item =>
    item.id === id
  );

  const notes =
    (order.notes || "") +
    "\n" +
    new Date().toLocaleString("ar-SA") +
    " — " +
    (profile.name || user.email) +
    ": " +
    note;

  const { error } = await sb
    .from("orders")
    .update({ notes })
    .eq("id", id);

  if (error) {

    toast(error.message);

  } else {

    await audit(id, "إضافة ملاحظة");

    await loadAll();
  }
}


/* =====================================
   تأكيد التسليم والتحصيل
===================================== */

async function deliver(id) {

  const order = orders.find(item => item.id === id);
  if (!order) return;

  // اختيار طريقة التحصيل بشكل واضح عند تسليم الطلب
  const choice = prompt(
    "اختر طريقة الدفع عند إكمال الطلب:\n1 - مدفوع نقدًا\n2 - مدفوع تحويل\n\nاكتب 1 أو 2"
  );

  if (choice === null) return;
  const method = choice.trim();
  if (method !== "1" && method !== "2") {
    toast("اختيار غير صحيح. اختر 1 للنقد أو 2 للتحويل.");
    return;
  }

  const cash = method === "1" ? Number(order.amount) : 0;
  const transfer = method === "2" ? Number(order.amount) : 0;
  const paymentStatus = method === "1" ? "مدفوع نقدًا" : "مدفوع تحويل";

  const recipient = prompt(
    "اسم الشخص الذي استلم الطلب (اختياري)",
    ""
  );
  if (recipient === null) return;

  const { error } = await sb
    .from("deliveries")
    .insert({
      order_id: id,
      employee_id: user.id,
      cash_amount: cash,
      transfer_amount: transfer,
      recipient_name: recipient || "",
      notes: paymentStatus
    });

  if (error) {
    toast("تعذر تسجيل التسليم والتحصيل: " + error.message);
    return;
  }

  const { error: updateError } = await sb
    .from("orders")
    .update({
      status: "تم التسليم",
      payment_status: paymentStatus,
      delivered_at: new Date().toISOString()
    })
    .eq("id", id);

  if (updateError) {
    toast("تم تسجيل التحصيل لكن تعذر تحديث الطلب: " + updateError.message);
    return;
  }

  await audit(id, "تأكيد التسليم - " + paymentStatus);
  toast("تم إكمال الطلب وتسجيله: " + paymentStatus);
  await loadAll();
}

/* =====================================
   إلغاء الطلب
===================================== */

async function cancelOrder(id) {

  if (!confirm("تأكيد إلغاء الطلب؟")) return;

  const { error } = await sb
    .from("orders")
    .update({ status: "ملغي" })
    .eq("id", id);

  if (error) {

    toast(error.message);

  } else {

    await audit(id, "إلغاء الطلب");

    await loadAll();
  }
}


/* =====================================
   إعادة إسناد الطلب
===================================== */

async function reassign(id) {

  const options = staff.filter(person =>
    person.active &&
    person.role === "employee"
  );

  if (!options.length) {
    toast("لا يوجد موظفون فعالون");
    return;
  }

  const choice = prompt(
    "أدخل رقم الموظف من القائمة:\n" +
    options.map((person, index) =>
      `${index + 1}. ${person.name}`
    ).join("\n")
  );

  if (choice === null) return;

  const index = Number(choice) - 1;

  if (
    !Number.isInteger(index) ||
    !options[index]
  ) {
    toast("رقم الموظف غير صحيح");
    return;
  }

  const oldEmployee =
    orders.find(order => order.id === id)?.assigned_to || null;

  const { error } = await sb
    .from("orders")
    .update({
      assigned_to: options[index].id
    })
    .eq("id", id);

  if (error) {

    toast(error.message);

  } else {

    await sb.from("assignment_history").insert({
      order_id: id,
      old_employee: oldEmployee,
      new_employee: options[index].id,
      changed_by: user.id
    });

    await audit(
      id,
      "إعادة إسناد إلى " + options[index].name
    );

    await loadAll();
  }
}


/* =====================================
   عرض صورة الفاتورة
===================================== */

async function viewInvoice(id) {

  const order = orders.find(item =>
    item.id === id
  );

  if (!order?.invoice_path) return;

  const { data, error } = await sb
    .storage
    .from("invoice-images")
    .createSignedUrl(order.invoice_path, 300);

  if (error) {
    toast(error.message);
    return;
  }

  window.open(
    data.signedUrl,
    "_blank",
    "noopener"
  );
}


/* =====================================
   سجل العمليات
===================================== */

async function audit(id, action) {

  const { error } = await sb
    .from("audit_logs")
    .insert({
      order_id: id,
      actor_id: user.id,
      action
    });

  if (error) {
    console.warn(
      "Audit log error:",
      error.message
    );
  }
}


/* =====================================
   قوائم الموظفين
===================================== */

function fillStaffSelects() {

  const options = staff
    .filter(person => person.role === "employee")
    .map(person => `
      <option value="${person.id}">
        ${esc(person.name)}
      </option>
    `)
    .join("");

  $("employeeFilter").innerHTML =
    '<option value="">كل الموظفين</option>' +
    options;

  $("settleEmployee").innerHTML = options;
}


/* =====================================
   الأرصدة والتسويات
===================================== */

async function loadBalances() {

  if (
    !isAdmin() &&
    profile?.role !== "employee"
  ) {
    toast("ليس لديك صلاحية");
    return;
  }

  let query = sb
    .from("employee_balances")
    .select("*");

  if (!isAdmin()) {
    query = query.eq(
      "employee_id",
      user.id
    );
  }

  const { data, error } = await query;

  if (error) {
    toast(error.message);
    return;
  }

  const rows = data || [];

  $("balancesList").innerHTML = `
    <div class="panel">
      <table class="table">
        <tr>
          <th>الموظف</th>
          <th>نقد</th>
          <th>تحويل</th>
        </tr>

        ${rows.map(balance => `
          <tr>
            <td>
              ${esc(
                staff.find(person =>
                  person.id === balance.employee_id
                )?.name || "موظف"
              )}
            </td>

            <td>${money(balance.cash_balance)}</td>

            <td>${money(balance.transfer_balance)}</td>
          </tr>
        `).join("")}

      </table>
    </div>
  `;

  if (isAdmin()) {

    const {
      data: history,
      error: historyError
    } = await sb
      .from("settlements")
      .select("*")
      .order("created_at", {
        ascending: false
      })
      .limit(50);

    if (historyError) {
      toast(historyError.message);
      return;
    }

    $("settlementHistory").innerHTML =
      "<h3>آخر التسويات</h3>" +

      (history || []).map(item => `
        <p>
          ${money(item.amount)}
          — ${esc(item.type)}
          — ${new Date(item.created_at).toLocaleString("ar-SA")}
          — ${esc(item.note || "")}
        </p>
      `).join("");
  }
}


/* =====================================
   تسجيل التسوية
===================================== */

$("settleBtn").onclick = async () => {

  if (!isAdmin()) {
    toast("هذه العملية للمدير فقط");
    return;
  }

  const employee = $("settleEmployee").value;
  const type = $("settleType").value;
  const amount = Number($("settleAmount").value);
  const note = $("settleNote").value;

  if (
    !employee ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    toast("أدخل الموظف والمبلغ");
    return;
  }

  const { error } = await sb
    .from("settlements")
    .insert({
      employee_id: employee,
      type,
      amount,
      note,
      created_by: user.id
    });

  if (error) {

    toast(error.message);

  } else {

    toast("تم تسجيل التسوية");

    $("settleAmount").value = "";

    await loadBalances();
  }
};


/* =====================================
   إدارة الموظفين
===================================== */

function renderStaff() {

  $("staffList").innerHTML =
    staff.map(person => `

      <div class="order">

        <b>${esc(person.name)}</b>
        — ${esc(person.email || "")}

        <br>

        <span class="pill">
          ${esc(person.role)}
        </span>

        <span class="pill">
          ${person.active ? "فعال" : "معطل"}
        </span>

        ${
          isAdmin() &&
          person.role === "employee"
            ? `
              <button
                class="secondary"
                onclick="toggleStaff(
                  '${person.id}',
                  ${!person.active}
                )">
                ${person.active ? "تعطيل" : "تفعيل"}
              </button>
            `
            : ""
        }

      </div>

    `).join("");
}


/* =====================================
   تفعيل وتعطيل موظف
===================================== */

async function toggleStaff(id, active) {

  const { error } = await sb
    .from("profiles")
    .update({ active })
    .eq("id", id);

  if (error) {

    toast(error.message);

  } else {

    await sb.from("audit_logs").insert({
      actor_id: user.id,
      action:
        (active ? "تفعيل" : "تعطيل") +
        " موظف " + id
    });

    await loadAll();
  }
}


/* =====================================
   إضافة موظف
===================================== */

$("addStaff").onclick = async () => {

  if (!isAdmin()) {
    toast("للمدير فقط");
    return;
  }

  const id = $("staffUid").value.trim();
  const name = $("staffName").value.trim();
  const email = $("staffEmail").value.trim();

  if (!id || !name) {
    toast("أدخل UUID والاسم");
    return;
  }

  const { error } = await sb
    .from("profiles")
    .upsert({
      id,
      name,
      email,
      role: "employee",
      active: true
    });

  if (error) {

    toast(error.message);

  } else {

    toast("تم ربط الموظف");

    await loadAll();
  }
};


/* =====================================
   التقارير
===================================== */

$("reportBtn").onclick = () => {

  const from = $("fromDate").value;
  const to = $("toDate").value;

  const list = orders.filter(order => {

    const date = order.created_at.slice(0, 10);

    return (
      (!from || date >= from) &&
      (!to || date <= to)
    );
  });

  const sum = list.reduce(
    (total, order) =>
      total + Number(order.amount || 0),
    0
  );

  $("reportOutput").innerHTML = `

    <p>
      عدد الطلبات:
      <b>${list.length}</b>
    </p>

    <p>
      إجمالي قيمة الطلبات:
      <b>${money(sum)}</b>
    </p>

    <p>
      تم التسليم:
      <b>
        ${list.filter(order =>
          order.status === "تم التسليم"
        ).length}
      </b>
    </p>

    <p>
      قيد العمل:
      <b>
        ${list.filter(order =>
          !["تم التسليم", "ملغي"].includes(order.status)
        ).length}
      </b>
    </p>

  `;

  window.reportData = list;
};


/* =====================================
   تصدير CSV
===================================== */

$("csvBtn").onclick = () => {

  const list = window.reportData || orders;

  const csv = [

    "رقم الطلب,العميل,الجوال,العنوان,المبلغ,الحالة,الموظف,تاريخ الإنشاء",

    ...list.map(order => [

      order.order_no || order.id,
      order.customer_name,
      order.phone,
      order.address,
      order.amount,
      order.status,

      staff.find(person =>
        person.id === order.assigned_to
      )?.name || "",

      order.created_at

    ].map(value =>
      '"' +
      String(value ?? "").replace(/"/g, '""') +
      '"'
    ).join(","))

  ].join("\n");

  const url = URL.createObjectURL(
    new Blob(
      ["\ufeff" + csv],
      { type: "text/csv;charset=utf-8" }
    )
  );

  const link = document.createElement("a");

  link.href = url;
  link.download = "talabat-report.csv";

  link.click();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
};


/* =====================================
   تشغيل التطبيق بعد تحميل الصفحة
===================================== */

window.addEventListener("load", () => {

  init().catch(error => {

    console.error(
      "Startup failure:",
      error
    );

    sb = null;

    showLogin();

    showConnectionMessage(
      "خطأ في تشغيل التطبيق: " +
      errorDetails(error)
    );

    toast(
      "خطأ في التشغيل: " +
      error.message
    );

  });

});
