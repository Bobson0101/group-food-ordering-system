import { initializeApp } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, addDoc, deleteDoc, updateDoc, onSnapshot, serverTimestamp, query, where, getDocFromServer, getDocsFromServer, writeBatch } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCdcxUwyQmuof1WMUAKAdMQGFnynxs8OFw",
    authDomain: "groupfoodorder-fbb0a.firebaseapp.com",
    projectId: "groupfoodorder-fbb0a",
    storageBucket: "groupfoodorder-fbb0a.firebasestorage.app",
    messagingSenderId: "319677945449",
    appId: "1:319677945449:web:023f93889584e64f94f4f8",
    measurementId: "G-R4ZQ4QT4X1"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = id => document.getElementById(id);
const uid = () => crypto.randomUUID();
const money = value => `$${Number(value).toLocaleString("zh-TW")}`;
const isValidMoney = value => Number.isFinite(value) && value >= 0 && value <= 100000 && Number.isSafeInteger(value * 2);

const defaultSizes = [
    { id: "medium", name: "中杯", extra: 0 },
    { id: "large", name: "大杯", extra: 10 }
];
const defaultToppings = [
    { id: "pearl", name: "珍珠", price: 10 },
    { id: "coconut", name: "椰果", price: 10 },
    { id: "pudding", name: "布丁", price: 15 }
];
const defaultSugar = ["正常糖", "少糖", "半糖", "微糖", "無糖"];
const defaultIce = ["正常冰", "少冰", "微冰", "去冰", "熱飲"];

const legacyRestaurants = [
    { id: 1, name: "好吃便當店", kind: "meal", menu: [{ id: 1, name: "雞腿便當", price: 110 }, { id: 2, name: "排骨便當", price: 100 }, { id: 3, name: "滷肉飯", price: 65 }] },
    { id: 2, name: "幸福麵食館", kind: "meal", menu: [{ id: 1, name: "牛肉麵", price: 150 }, { id: 2, name: "乾麵", price: 65 }, { id: 3, name: "餛飩湯", price: 50 }] },
    { id: 3, name: "每日飲料店", kind: "drink", menu: [{ id: 1, name: "珍珠奶茶", price: 60 }, { id: 2, name: "紅茶", price: 30 }, { id: 3, name: "綠茶", price: 30 }] }
];

let currentUser = null;
let restaurants = [];
let currentGroupId = null;
let currentGroup = null;
let venues = [];
let cart = [];
let orders = [];
let editingOrderId = null;
let savingOrder = false;
let catalogEditingId = null;
let catalogEditor = null;
let groupEditors = [];
let customizer = null;
let unsubscribeRestaurants = null;
let unsubscribeGroup = null;
let unsubscribeOrders = null;
let unsubscribeHistory = null;
let unsubscribeActiveGroups = null;
let activeGroups = [];
let activeGroupsLoaded = false;
let autoJoinEnabled = true;
let startupGroupId = new URLSearchParams(location.search).get("group");
const checkedPublication = new Set();
let historyRecords = [];
let historyLoaded = false;
let archiveSaving = false;
let statusBusy = false;
const savedHistoryIds = new Set();
const deletingOrderIds = new Set();

function node(tag, className = "", content) {
    const result = document.createElement(tag);
    if (className) result.className = className;
    if (content !== undefined) result.textContent = content;
    return result;
}

function makeIcon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "ui-icon");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", `#icon-${name}`);
    svg.appendChild(use);
    return svg;
}

function iconTextNode(tag, className, iconName, label) {
    const result = node(tag, className);
    result.append(makeIcon(iconName), document.createTextNode(` ${label}`));
    return result;
}

function setStatus(message, isError = false) {
    $("statusText").textContent = message;
    $("statusText").dataset.error = String(isError);
}

function labeledInput(labelText, value = "", type = "text", limit = 60) {
    const label = node("label", "", labelText);
    const input = node("input");
    input.type = type;
    input.value = value;
    if (type === "text") input.maxLength = limit;
    if (type === "number") {
        input.min = "0";
        input.max = "100000";
        input.step = "1";
    }
    label.appendChild(input);
    return { label, input };
}

function updateDishReorderButtons(container) {
    const rows = [...container.children].filter(row => row.classList.contains("dish-editor-row"));
    rows.forEach((row, index) => {
        row.querySelector(".dish-move-up").disabled = index === 0;
        row.querySelector(".dish-move-down").disabled = index === rows.length - 1;
        row.querySelector(".dish-move-to").disabled = rows.length < 2;
    });
}

function moveDishRow(container, row, targetIndex) {
    const rows = [...container.children].filter(item => item.classList.contains("dish-editor-row"));
    const currentIndex = rows.indexOf(row);
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= rows.length || targetIndex === currentIndex) return;
    if (targetIndex > currentIndex) rows[targetIndex].after(row);
    else rows[targetIndex].before(row);
    updateDishReorderButtons(container);
    row.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function addEditorRow(container, kind, item = null) {
    const row = node("div", "editor-grid");
    row.dataset.id = item?.id !== undefined ? String(item.id) : uid();
    const label = labeledInput(kind === "dish" ? "品項名稱" : kind === "size" ? "杯型" : "加料名稱", item?.name ?? "", "text", 50);
    const value = labeledInput(kind === "dish" ? "價格" : kind === "size" ? "加價" : "加料價", String(item?.price ?? item?.extra ?? ""), "number");
    if (kind === "dish") value.input.step = "0.5";
    const remove = node("button", "danger small-btn", "刪除");
    remove.type = "button";
    remove.addEventListener("click", () => {
        row.remove();
        if (kind === "dish") updateDishReorderButtons(container);
    });
    row.append(label.label, value.label);
    if (kind === "dish") {
        row.classList.add("dish-editor-row");
        label.label.classList.add("dish-name-label");
        const variant = labeledInput("各杯型實際售價（例如 medium:25,large:30；可留白）", Object.entries(item?.sizePrices ?? {}).map(([key, price]) => `${key}:${price}`).join(","), "text", 250);
        variant.label.classList.add("drink-specific-field");
        variant.input.classList.add("dish-size-prices");
        const allowed = labeledInput("允許冰量（例如 少冰；留白代表不限）", (item?.allowedIce ?? []).join("、"), "text", 160);
        allowed.label.classList.add("drink-specific-field");
        allowed.input.classList.add("dish-allowed-ice");
        row.append(variant.label, allowed.label);
        const buttons = node("div", "dish-reorder-actions");
        const up = node("button", "secondary small-btn dish-move-up", "↑ 上移");
        const down = node("button", "secondary small-btn dish-move-down", "↓ 下移");
        const to = node("button", "secondary small-btn dish-move-to", "移至序號");
        [up, down, to].forEach(button => { button.type = "button"; });
        up.addEventListener("click", () => {
            const rows = [...container.children].filter(value => value.classList.contains("dish-editor-row"));
            moveDishRow(container, row, rows.indexOf(row) - 1);
        });
        down.addEventListener("click", () => {
            const rows = [...container.children].filter(value => value.classList.contains("dish-editor-row"));
            moveDishRow(container, row, rows.indexOf(row) + 1);
        });
        to.addEventListener("click", () => {
            const rows = [...container.children].filter(value => value.classList.contains("dish-editor-row"));
            const current = rows.indexOf(row);
            const answer = prompt(`「${label.input.value.trim() || `第 ${current + 1} 項`}」要移到第幾項？請輸入 1～${rows.length}`, String(current + 1));
            if (answer === null) return;
            const target = Number(answer.trim());
            if (!Number.isInteger(target) || target < 1 || target > rows.length) {
                alert(`請輸入 1～${rows.length} 的整數序號`);
                return;
            }
            moveDishRow(container, row, target - 1);
        });
        buttons.append(up, down, to, remove);
        row.appendChild(buttons);
    } else {
        row.appendChild(remove);
    }
    container.appendChild(row);
    if (kind === "dish") updateDishReorderButtons(container);
}

function parseRows(container, kind, required = true) {
    const rows = [...container.querySelectorAll(":scope > .editor-grid")];
    const max = kind === "dish" ? 120 : 12;
    if ((required && rows.length === 0) || rows.length > max) {
        throw new Error(`${kind === "dish" ? "餐點" : kind === "size" ? "杯型" : "加料"}數量必須為 ${required ? "1" : "0"}～${max} 項`);
    }
    return rows.map((row, index) => {
        const name = row.querySelector('input[type="text"]').value.trim();
        const raw = row.querySelector('input[type="number"]').value.trim();
        const value = Number(raw);
        if (!name) throw new Error(`第 ${index + 1} 項名稱不可空白`);
        if (!raw || (kind === "dish" ? !isValidMoney(value) : !Number.isSafeInteger(value) || value < 0 || value > 100000)) {
            throw new Error(`「${name}」價格不正確。餐點價格可填整數或 0.5 元，杯型與加料須填整數`);
        }
        const id = row.dataset.id;
        if (kind === "size") return { id, name, extra: value };
        if (kind === "topping") return { id, name, price: value };
        const dish = { id, name, price: value };
        const variantText = row.querySelector(".dish-size-prices")?.value.trim() ?? "";
        if (variantText) {
            const variant = {};
            for (const entry of variantText.split(/[,，、]/)) {
                const found = entry.trim().match(/^([a-zA-Z0-9_-]+)\s*:\s*(\d+)$/);
                if (!found || Object.prototype.hasOwnProperty.call(variant, found?.[1])) throw new Error(`「${name}」杯型售價格式錯誤，請使用 medium:25,large:30`);
                const actualPrice = Number(found[2]);
                if (!Number.isSafeInteger(actualPrice) || actualPrice > 100000) throw new Error(`「${name}」杯型售價不正確`);
                variant[found[1]] = actualPrice;
            }
            dish.sizePrices = variant;
        }
        const iceText = row.querySelector(".dish-allowed-ice")?.value.trim() ?? "";
        if (iceText) dish.allowedIce = [...new Set(iceText.split(/[、,，]/).map(v => v.trim()).filter(Boolean))];
        return dish;
    });
}

function readTextOptions(input, label) {
    const values = input.value.split(/[、,，\n]/).map(value => value.trim()).filter(Boolean);
    if (values.length === 0 || values.length > 10 || values.some(value => value.length > 20)) {
        throw new Error(`${label}必須有 1～10 項，每項最多 20 字`);
    }
    return [...new Set(values)];
}

function normalizeVenue(data) {
    const kind = data.kind === "drink" ? "drink" : "meal";
    return {
        id: String(data.id ?? uid()),
        restaurantId: String(data.restaurantId ?? data.id ?? ""),
        name: String(data.name ?? ""),
        kind,
        menu: Array.isArray(data.menu) ? data.menu.map(item => ({
            id: String(item.id),
            name: String(item.name),
            price: Number(item.price),
            ...(item.sizePrices && typeof item.sizePrices === "object" ? { sizePrices: { ...item.sizePrices } } : {}),
            ...(Array.isArray(item.allowedIce) ? { allowedIce: [...item.allowedIce] } : {})
        })) : [],
        sizes: kind === "drink" && Array.isArray(data.sizes) && data.sizes.length ? data.sizes : structuredClone(defaultSizes),
        toppings: kind === "drink" && Array.isArray(data.toppings) ? data.toppings : structuredClone(defaultToppings),
        sugarLevels: kind === "drink" && Array.isArray(data.sugarLevels) && data.sugarLevels.length ? data.sugarLevels : [...defaultSugar],
        iceLevels: kind === "drink" && Array.isArray(data.iceLevels) && data.iceLevels.length ? data.iceLevels : [...defaultIce]
    };
}

function makeEditor(container, data, allowKindChange = false) {
    container.replaceChildren();
    const panel = node("div", "editor-pane");
    const nameField = labeledInput("餐廳名稱", data?.name ?? "");
    const kindLabel = node("label", "", "餐廳類型");
    const kindSelect = node("select");
    [["meal", "餐廳／餐點"], ["drink", "飲料店"]].forEach(([value, text]) => {
        const option = node("option", "", text);
        option.value = value;
        kindSelect.appendChild(option);
    });
    kindSelect.value = data?.kind === "drink" ? "drink" : "meal";
    kindSelect.disabled = !allowKindChange;
    kindLabel.appendChild(kindSelect);
    const fields = node("div", "selection-grid");
    fields.append(nameField.label, kindLabel);
    const dishTitle = node("h4", "", "菜單品項與基本價格（可調整順序）");
    const dishList = node("div", "dish-editor-list");
    const addDish = node("button", "secondary small-btn", "＋ 新增品項");
    addDish.type = "button";
    addDish.addEventListener("click", () => {
        addEditorRow(dishList, "dish");
        dishList.querySelectorAll(".drink-specific-field").forEach(element => { element.hidden = kindSelect.value !== "drink"; });
    });
    (data?.menu?.length ? data.menu : [{ id: uid(), name: "", price: "" }]).forEach(item => addEditorRow(dishList, "dish", item));

    const drinkExtra = node("div");
    const sizeTitle = node("h4", "", "杯型及加價");
    const sizeList = node("div");
    const addSize = node("button", "secondary small-btn", "＋ 新增杯型");
    addSize.type = "button";
    addSize.addEventListener("click", () => addEditorRow(sizeList, "size"));
    (data?.sizes ?? defaultSizes).forEach(item => addEditorRow(sizeList, "size", item));
    const toppingTitle = node("h4", "", "加料及加價");
    const toppingList = node("div");
    const addTopping = node("button", "secondary small-btn", "＋ 新增加料");
    addTopping.type = "button";
    addTopping.addEventListener("click", () => addEditorRow(toppingList, "topping"));
    (data?.toppings ?? defaultToppings).forEach(item => addEditorRow(toppingList, "topping", item));
    const sugarField = labeledInput("甜度（以逗號分隔）", (data?.sugarLevels ?? defaultSugar).join("、"), "text", 250);
    const iceField = labeledInput("冰量（以逗號分隔）", (data?.iceLevels ?? defaultIce).join("、"), "text", 250);
    drinkExtra.append(sizeTitle, sizeList, addSize, toppingTitle, toppingList, addTopping, sugarField.label, iceField.label);
    const changeKind = () => {
        const isDrink = kindSelect.value === "drink";
        drinkExtra.hidden = !isDrink;
        dishList.querySelectorAll(".drink-specific-field").forEach(element => { element.hidden = !isDrink; });
    };
    kindSelect.addEventListener("change", changeKind);
    changeKind();
    const reorderHint = node("p", "muted small", "可用「上移」「下移」或「移至序號」調整品項排列；儲存後會保留這個順序。");
    panel.append(fields, dishTitle, reorderHint, dishList, addDish, drinkExtra);
    container.appendChild(panel);

    return {
        panel,
        collect() {
            const name = nameField.input.value.trim();
            if (!name || name.length > 60) throw new Error("餐廳名稱請輸入 1～60 字");
            const kind = kindSelect.value;
            const menu = parseRows(dishList, "dish").map(item => kind === "drink" ? item : ({ id: item.id, name: item.name, price: item.price }));
            const result = { name, kind, menu };
            if (kind === "drink") {
                result.sizes = parseRows(sizeList, "size");
                result.toppings = parseRows(toppingList, "topping", false);
                result.sugarLevels = readTextOptions(sugarField.input, "甜度");
                result.iceLevels = readTextOptions(iceField.input, "冰量");
                validateDishVariants(result.menu, result.sizes, result.iceLevels);
            } else {
                result.sizes = [];
                result.toppings = [];
                result.sugarLevels = [];
                result.iceLevels = [];
            }
            return result;
        }
    };
}

function publicGroupRef(groupId) {
    return doc(db, "activeGroups", groupId);
}

function publicGroupData(group = currentGroup, groupVenues = venues) {
    return {
        groupId: String(group.id),
        ownerUid: String(group.ownerUid),
        venueNames: groupVenues.map(value => String(value.name)),
        publishedAt: serverTimestamp()
    };
}

function sortedActiveGroups() {
    return [...activeGroups].sort((a, b) => {
        const recent = (b.publishedAt?.toMillis?.() || 0) - (a.publishedAt?.toMillis?.() || 0);
        return recent || String(a.id).localeCompare(String(b.id));
    });
}

function renderActiveGroups() {
    const container = $("active-group-list");
    container.replaceChildren();
    const lastGroupId = localStorage.getItem("lastGroupId");
    $("lastGroupBtn").hidden = !lastGroupId || lastGroupId === currentGroupId;
    if (!activeGroupsLoaded) {
        container.appendChild(node("p", "muted", "正在查詢公開中的訂餐團…"));
        return;
    }
    if (!activeGroups.length) {
        container.appendChild(node("p", "muted", "目前沒有公開中的訂餐團。請團主建立新團，或開啟舊團後按「將本團公開給網站訪客」。"));
        return;
    }
    const sorted = sortedActiveGroups();
    if (sorted.length > 1) {
        container.appendChild(node("p", "directory-warning", "目前有多個公開訂餐團。首頁預設進入最新公開的一團，請確認下方團號及店家；如果不是要訂的團，請點選其他團的「切換至此團」。"));
    }
    sorted.forEach((group, index) => {
        const card = node("article", "restaurant-card active-group-card");
        card.appendChild(iconTextNode("p", "eyebrow", "status-dot", index === 0 ? "最新公開訂餐團" : "開放點餐中"));
        card.appendChild(node("h3", "", Array.isArray(group.venueNames) ? group.venueNames.join(" ＋ ") : "訂餐團"));
        card.appendChild(node("p", "muted small", `團號：${group.id}`));
        const actions = node("div", "actions");
        const button = group.id === currentGroupId
            ? iconTextNode("button", "", "circle-check", "目前正在此團")
            : node("button", "", "切換至此團");
        button.disabled = group.id === currentGroupId;
        button.addEventListener("click", () => enterGroup(group.id));
        actions.appendChild(button);
        card.appendChild(actions);
        container.appendChild(card);
    });
}

function showDirectory() {
    autoJoinEnabled = false;
    startupGroupId = null;
    if (unsubscribeGroup) unsubscribeGroup();
    if (unsubscribeOrders) unsubscribeOrders();
    unsubscribeGroup = null;
    unsubscribeOrders = null;
    currentGroupId = null;
    currentGroup = null;
    venues = [];
    orders = [];
    cart = [];
    editingOrderId = null;
    customizer = null;
    $("group-area").hidden = true;
    $("drink-customizer").hidden = true;
    $("group-menu-editor").hidden = true;
    $("order-feedback").hidden = true;
    const url = new URL(location.href);
    url.searchParams.delete("group");
    history.replaceState({}, "", url);
    setStatus("請選擇目前開放的訂餐團");
    renderActiveGroups();
    $("active-groups-section").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function publishCurrentGroup(showMessage = true) {
    if (!isOwner() || currentGroup.status !== "open") {
        if (showMessage) alert("只有正在開放的訂餐團團主可以公開訂餐");
        return;
    }
    const groupId = currentGroupId;
    const group = { ...currentGroup };
    const names = venues.map(value => String(value.name));
    try {
        await setDoc(publicGroupRef(groupId), publicGroupData(group, venues));
        if (showMessage) alert("已公開本團。手機直接開啟網站即可看到這次訂餐。");
    } catch (error) {
        console.error(error);
        if (showMessage) alert("公開訂餐團失敗：" + error.message);
        else setStatus("訂餐團已建立，但公開入口設定失敗：" + error.message, true);
    }
}

async function publishOldGroupIfNeeded(groupId) {
    if (checkedPublication.has(groupId)) return;
    checkedPublication.add(groupId);
    try {
        const saved = await getDocFromServer(publicGroupRef(groupId));
        if (!saved.exists() && currentGroupId === groupId && isOwner() && currentGroup.status === "open") {
            await publishCurrentGroup(false);
        }
    } catch (error) {
        console.error(error);
        setStatus("舊團公開入口設定失敗，請按「將本團公開給網站訪客」重試：" + error.message, true);
    }
}

function listenForActiveGroups() {
    if (unsubscribeActiveGroups) unsubscribeActiveGroups();
    unsubscribeActiveGroups = onSnapshot(collection(db, "activeGroups"), snapshot => {
        activeGroupsLoaded = true;
        activeGroups = snapshot.docs.map(value => ({ id: value.id, ...value.data() }));
        renderActiveGroups();
        if (!startupGroupId && autoJoinEnabled && !currentGroupId && activeGroups.length > 0) {
            const target = sortedActiveGroups()[0];
            autoJoinEnabled = false;
            enterGroup(target.id);
        }
    }, error => {
        activeGroupsLoaded = true;
        setStatus("公開訂餐團讀取失敗：" + error.message + "。請確認已發布 V20 Firestore 規則。", true);
        renderActiveGroups();
    });
}

function renderLibrary() {
    const container = $("restaurant-library");
    container.replaceChildren();
    const sorted = [...restaurants].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, "zh-TW"));
    if (sorted.length === 0) container.appendChild(node("p", "muted", "尚未建立永久菜單。請先點「新增餐廳」。"));
    sorted.forEach(restaurant => {
        const card = node("article", "restaurant-card");
        const isDrink = restaurant.kind === "drink";
        const type = isDrink ? "飲料店" : "餐廳";
        card.append(iconTextNode("p", "store-type", isDrink ? "cup" : "store", type), node("h3", "", restaurant.name), node("p", "", `${restaurant.menu.length} 個品項・永久保存`));
        const mine = restaurant.ownerUid === currentUser?.uid;
        card.appendChild(node("p", "muted small", mine ? "由你建立，可編輯" : "其他團主建立，可選用菜單"));
        if (mine) {
            const actions = node("div", "actions");
            const edit = node("button", "secondary small-btn", "編輯菜單");
            const remove = node("button", "danger small-btn", "刪除餐廳");
            edit.addEventListener("click", () => openCatalogEditor(restaurant));
            remove.addEventListener("click", () => removeRestaurant(restaurant));
            actions.append(edit, remove);
            card.appendChild(actions);
        }
        container.appendChild(card);
    });
    renderRestaurantSelectors();
}

function renderRestaurantSelectors() {
    const meal = $("mealRestaurantSelect");
    const drink = $("drinkRestaurantSelect");
    const oldMeal = meal.value;
    const oldDrink = drink.value;
    [meal, drink].forEach((select, index) => {
        select.replaceChildren();
        const none = node("option", "", index === 0 ? "不選餐廳" : "不選飲料店");
        none.value = "";
        select.appendChild(none);
        restaurants.filter(item => item.kind === (index === 0 ? "meal" : "drink")).forEach(item => {
            const option = node("option", "", item.name);
            option.value = item.id;
            select.appendChild(option);
        });
    });
    meal.value = restaurants.some(item => item.id === oldMeal && item.kind === "meal") ? oldMeal : "";
    drink.value = restaurants.some(item => item.id === oldDrink && item.kind === "drink") ? oldDrink : "";
    $("createGroupBtn").disabled = !currentUser || (!meal.value && !drink.value);
}

function validImportedName(value, label, maxLength = 50) {
    if (typeof value !== "string") throw new Error(`${label}必須是文字`);
    const name = value.trim();
    if (!name || name.length > maxLength) throw new Error(`${label}必須為 1～${maxLength} 個字`);
    return name;
}

function validImportedMoney(value, label) {
    if (!isValidMoney(value)) {
        throw new Error(`${label}必須是 0～100000，並以 0.5 元為單位`);
    }
    return value;
}

function validImportedInteger(value, label) {
    if (!Number.isSafeInteger(value) || value < 0 || value > 100000) {
        throw new Error(`${label}必須是 0～100000 的整數`);
    }
    return value;
}

function validateImportedRows(items, kind, limit, required = true) {
    const title = kind === "dish" ? "餐點" : kind === "size" ? "杯型" : "加料";
    if (!Array.isArray(items) || items.length > limit || (required && items.length === 0)) {
        throw new Error(`${title}資料必須有 ${required ? "1" : "0"}～${limit} 筆`);
    }
    const ids = new Set();
    return items.map((item, index) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
            throw new Error(`${title}第 ${index + 1} 筆資料格式錯誤`);
        }
        const name = validImportedName(item.name, `${title}第 ${index + 1} 筆名稱`);
        const id = item.id === undefined || item.id === null ? uid() : String(item.id);
        if (!id || id.length > 100 || ids.has(id)) throw new Error(`${title}「${name}」的 ID 重複或不正確`);
        ids.add(id);
        if (kind === "size") return { id, name, extra: validImportedInteger(item.extra, `「${name}」加價`) };
        return { id, name, price: kind === "dish" ? validImportedMoney(item.price, `「${name}」價格`) : validImportedInteger(item.price, `「${name}」價格`) };
    });
}

function validateImportedOptions(values, label, fallback) {
    if (values === undefined) return [...fallback];
    if (!Array.isArray(values) || !values.length || values.length > 10) throw new Error(`${label}必須為 1～10 個選項`);
    const output = values.map((value, index) => validImportedName(value, `${label}第 ${index + 1} 項`, 20));
    if (new Set(output).size !== output.length) throw new Error(`${label}不能有重複選項`);
    return output;
}

function validateDishVariants(menu, sizes, iceLevels) {
    const knownSizeIds = new Set(sizes.map(value => String(value.id)));
    const knownIceLevels = new Set(iceLevels);
    for (const dish of menu) {
        if (dish.sizePrices !== undefined) {
            const priceMap = dish.sizePrices;
            if (!priceMap || typeof priceMap !== "object" || Array.isArray(priceMap) || Object.keys(priceMap).length === 0 || Object.keys(priceMap).length > 12) {
                throw new Error(`「${dish.name}」杯型售價必須是非空物件`);
            }
            for (const [sizeId, price] of Object.entries(priceMap)) {
                if (!knownSizeIds.has(sizeId)) throw new Error(`「${dish.name}」找不到杯型 ${sizeId}`);
                validImportedInteger(price, `「${dish.name}」的 ${sizeId} 售價`);
            }
        }
        if (dish.allowedIce !== undefined) {
            if (!Array.isArray(dish.allowedIce) || !dish.allowedIce.length || dish.allowedIce.length > 10 || new Set(dish.allowedIce).size !== dish.allowedIce.length || dish.allowedIce.some(value => !knownIceLevels.has(value))) {
                throw new Error(`「${dish.name}」允許冰量的設定有誤`);
            }
        }
    }
}

function validateImportedRestaurant(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("JSON 最外層必須是餐廳資料物件");
    const name = validImportedName(raw.name, "餐廳名稱", 60);
    if (raw.kind !== "meal" && raw.kind !== "drink") throw new Error("餐廳類型 kind 必須是 meal 或 drink");
    const menu = validateImportedRows(raw.menu, "dish", 120).map((dish, index) => {
        const source = raw.menu[index];
        if (source.sizePrices !== undefined) dish.sizePrices = source.sizePrices;
        if (source.allowedIce !== undefined) dish.allowedIce = source.allowedIce;
        return dish;
    });
    if (catalogEditingId) {
        const existing = restaurants.find(item => item.id === catalogEditingId);
        if (!existing || existing.kind !== raw.kind) throw new Error("編輯既有餐廳時，不可以匯入其他餐廳類型的菜單");
    }
    const result = { name, kind: raw.kind, menu };
    if (raw.kind === "drink") {
        result.sizes = validateImportedRows(raw.sizes?.length ? raw.sizes : defaultSizes, "size", 12);
        result.toppings = validateImportedRows(raw.toppings === undefined ? defaultToppings : raw.toppings, "topping", 12, false);
        result.sugarLevels = validateImportedOptions(raw.sugarLevels?.length ? raw.sugarLevels : undefined, "甜度", defaultSugar);
        result.iceLevels = validateImportedOptions(raw.iceLevels?.length ? raw.iceLevels : undefined, "冰量", defaultIce);
        validateDishVariants(result.menu, result.sizes, result.iceLevels);
    } else {
        result.sizes = [];
        result.toppings = [];
        result.sugarLevels = [];
        result.iceLevels = [];
    }
    return result;
}

function showMenuImportFeedback(message, error = false) {
    const feedback = $("menu-import-feedback");
    feedback.hidden = !message;
    feedback.textContent = message;
    feedback.dataset.error = String(error);
}

function showMenuImportPreview(data) {
    const preview = $("menu-import-preview");
    const content = $("menu-import-preview-content");
    content.replaceChildren();
    $("menu-import-preview-title").textContent = `${data.name}｜${data.menu.length} 個品項｜點開核對全部價格`;
    const table = node("table", "import-preview-table");
    const header = node("tr");
    for (const label of ["#", "餐點名稱", "價格"]) header.appendChild(node("th", "", label));
    const thead = node("thead");
    thead.appendChild(header);
    table.appendChild(thead);
    const body = node("tbody");
    data.menu.forEach((item, index) => {
        const row = node("tr");
        const priceText = data.kind === "drink" && item.sizePrices
            ? data.sizes.filter(size => Object.hasOwn(item.sizePrices, String(size.id))).map(size => `${size.name} ${money(item.sizePrices[size.id])}`).join("／")
            : money(item.price);
        row.append(node("td", "", String(index + 1)), node("td", "", item.name), node("td", "", priceText));
        body.appendChild(row);
    });
    table.appendChild(body);
    content.appendChild(table);
    if (data.kind === "drink") {
        content.appendChild(node("p", "muted small", `杯型 ${data.sizes.length} 種、加料 ${data.toppings.length} 種、甜度 ${data.sugarLevels.length} 種、冰量 ${data.iceLevels.length} 種。請在下方核對設定。`));
    }
    preview.hidden = false;
    preview.open = true;
}

async function importRestaurantJson(event) {
    const file = event.target.files?.[0];
    if (!file || !currentUser || !catalogEditor) return;
    try {
        if (file.size > 100 * 1024) throw new Error("JSON 檔案不可超過 100 KB");
        if (!/\.json$/i.test(file.name)) throw new Error("請選擇 .json 格式的檔案");
        const source = await file.text();
        let raw;
        try { raw = JSON.parse(source); } catch { throw new Error("檔案不是有效的 JSON 格式"); }
        const data = validateImportedRestaurant(raw);
        if (catalogEditingId && !confirm(`確定以「${data.name}」匯入資料取代目前編輯欄位？Firebase 內容要等你按下「儲存永久菜單」才會更改。`)) return;
        catalogEditor = makeEditor($("catalog-editor-content"), data, !catalogEditingId);
        showMenuImportPreview(data);
        showMenuImportFeedback(`已讀取「${data.name}」共 ${data.menu.length} 個品項。請核對資料並按下方「儲存永久菜單」才會永久保存。`);
    } catch (error) {
        showMenuImportFeedback("匯入失敗：" + error.message, true);
    } finally {
        event.target.value = "";
    }
}

function openCatalogEditor(restaurant = null) {
    if (!currentUser) return alert("Firebase 尚未連線");
    catalogEditingId = restaurant?.id ?? null;
    $("catalog-editor-title").textContent = restaurant ? `編輯永久菜單：${restaurant.name}` : "新增永久餐廳菜單";
    catalogEditor = makeEditor($("catalog-editor-content"), restaurant, !restaurant);
    $("restaurantJsonFile").value = "";
    $("menu-import-preview").hidden = true;
    showMenuImportFeedback("");
    $("catalog-editor").hidden = false;
    $("catalog-editor").scrollIntoView({ behavior: "smooth", block: "start" });
}

function closeCatalogEditor() {
    $("catalog-editor").hidden = true;
    catalogEditor = null;
    catalogEditingId = null;
}

async function saveRestaurant() {
    if (!currentUser || !catalogEditor) return;
    let data;
    try { data = catalogEditor.collect(); } catch (error) { return alert(error.message); }
    if (!catalogEditingId && restaurants.some(item => item.name === data.name && item.kind === data.kind)) {
        if (!confirm(`已經有同名的「${data.name}」，確定還要新增另一家嗎？`)) return;
    }
    const button = $("saveRestaurantBtn");
    button.disabled = true;
    try {
        if (catalogEditingId) {
            await updateDoc(doc(db, "restaurants", catalogEditingId), { ...data, updatedAt: serverTimestamp() });
        } else {
            const ref = doc(collection(db, "restaurants"));
            await setDoc(ref, { ...data, ownerUid: currentUser.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        closeCatalogEditor();
        alert("永久菜單已儲存。下次建立訂餐團可直接選用。");
    } catch (error) {
        console.error(error);
        alert("儲存餐廳失敗：" + error.message);
    } finally {
        button.disabled = false;
    }
}

async function removeRestaurant(restaurant) {
    if (!currentUser || restaurant.ownerUid !== currentUser.uid) return;
    if (!confirm(`確定永久刪除「${restaurant.name}」？舊訂餐團及已送出的訂單不受影響。`)) return;
    try {
        await deleteDoc(doc(db, "restaurants", restaurant.id));
        if (catalogEditingId === restaurant.id) closeCatalogEditor();
    } catch (error) {
        alert("刪除失敗：" + error.message);
    }
}

function snapshotRestaurant(restaurant) {
    return normalizeVenue({ ...restaurant, id: restaurant.id, restaurantId: restaurant.id });
}

async function createGroup() {
    if (!currentUser) return;
    const ids = [$("mealRestaurantSelect").value, $("drinkRestaurantSelect").value].filter(Boolean);
    if (!ids.length) return alert("至少選擇一家餐廳或飲料店");
    const selected = ids.map(id => restaurants.find(item => item.id === id));
    if (selected.some(item => !item)) return alert("餐廳已被移除，請重新選擇");
    if (currentGroupId && !confirm("建立新訂餐團？原本的訂餐團與訂單會保留在雲端。")) return;
    const button = $("createGroupBtn");
    button.disabled = true;
    autoJoinEnabled = false;
    setStatus("正在建立訂餐團...");
    try {
        const ref = doc(collection(db, "groups"));
        const groupData = {
            venues: selected.map(snapshotRestaurant),
            ownerUid: currentUser.uid,
            status: "open",
            createdAt: serverTimestamp()
        };
        const batch = writeBatch(db);
        batch.set(ref, groupData);
        batch.set(publicGroupRef(ref.id), {
            groupId: ref.id,
            ownerUid: currentUser.uid,
            venueNames: selected.map(value => value.name),
            publishedAt: serverTimestamp()
        });
        await batch.commit();
        checkedPublication.add(ref.id);
        autoJoinEnabled = false;
        enterGroup(ref.id);
    } catch (error) {
        console.error(error);
        setStatus("建立訂餐團失敗：" + error.message, true);
    } finally {
        renderRestaurantSelectors();
    }
}

function resolveVenues(group) {
    if (Array.isArray(group.venues) && group.venues.length) {
        return group.venues.map(normalizeVenue);
    }
    const legacy = legacyRestaurants.find(item => item.id === group.restaurantId);
    const menu = Array.isArray(group.menu) && group.menu.length ? group.menu : legacy?.menu;
    if (!menu?.length) return [];
    return [normalizeVenue({
        id: "legacy",
        restaurantId: String(group.restaurantId ?? "legacy"),
        name: group.restaurantName || legacy?.name || "舊版餐廳",
        kind: legacy?.kind ?? "meal",
        menu,
        sizes: [],
        toppings: [],
        sugarLevels: [],
        iceLevels: []
    })];
}

function getGroupUrl() {
    const url = new URL(location.href);
    url.searchParams.set("group", currentGroupId);
    return url.toString();
}

function saveCart() {
    if (!currentGroupId) return;
    try {
        localStorage.setItem("groupCart_" + currentGroupId, JSON.stringify(cart));
    } catch (error) {
        console.error(error);
    }
}

function loadCart(groupId) {
    try {
        return JSON.parse(localStorage.getItem("groupCart_" + groupId) || "[]");
    } catch (error) {
        return [];
    }
}

function asCartItem(item) {
    const venueId = String(item.venueId ?? "legacy");
    const venue = venues.find(value => value.id === venueId);
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice ?? item.price);
    if (!venue || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 999 || !isValidMoney(unitPrice)) return null;
    const normalized = {
        venueId,
        venueName: String(item.venueName ?? venue.name),
        kind: item.kind === "drink" || (item.kind === undefined && venue.kind === "drink") ? "drink" : "meal",
        dishId: String(item.dishId ?? item.id),
        name: String(item.name),
        basePrice: Number(item.basePrice ?? item.price),
        unitPrice,
        price: unitPrice,
        quantity,
        sizeId: String(item.sizeId ?? ""),
        sizeName: String(item.sizeName ?? ""),
        sizeExtra: Number(item.sizeExtra ?? 0),
        sugar: String(item.sugar ?? ""),
        ice: String(item.ice ?? ""),
        toppings: Array.isArray(item.toppings) ? item.toppings.map(t => ({ id: String(t.id), name: String(t.name), price: Number(t.price) })) : [],
        note: String(item.note ?? "")
    };
    return normalized;
}

function cartKey(item) {
    return [item.venueId, item.dishId, item.sizeId, item.sugar, item.ice, item.note, item.unitPrice, ...item.toppings.map(value => value.id).sort()].join("|");
}

function isOwner() {
    return Boolean(currentUser && currentGroup && currentUser.uid === currentGroup.ownerUid);
}

function updateOrderForm() {
    const enabled = currentGroup?.status === "open";
    $("submitOrderBtn").textContent = editingOrderId ? "儲存修改" : "送出我的訂單";
    $("submitOrderBtn").disabled = !enabled || savingOrder;
    $("customerName").disabled = !enabled;
    $("cancelEditBtn").hidden = !editingOrderId;
    $("cancelEditBtn").disabled = savingOrder;
}

function enterGroup(groupId) {
    if (!/^[A-Za-z0-9]{20}$/.test(groupId)) return setStatus("訂餐團連結格式錯誤", true);
    if (unsubscribeGroup) unsubscribeGroup();
    if (unsubscribeOrders) unsubscribeOrders();
    unsubscribeGroup = null;
    unsubscribeOrders = null;
    currentGroupId = groupId;
    currentGroup = null;
    venues = [];
    orders = [];
    cart = [];
    editingOrderId = null;
    customizer = null;
    $("group-area").hidden = true;
    $("group-sync").textContent = "正在載入此團的訂單…";
    $("drink-customizer").hidden = true;
    $("group-menu-editor").hidden = true;
    $("customerName").value = "";
    $("order-feedback").hidden = true;
    const url = new URL(location.href);
    url.searchParams.set("group", groupId);
    history.replaceState({}, "", url);
    localStorage.setItem("lastGroupId", groupId);
    autoJoinEnabled = false;
    setStatus("正在讀取訂餐團...");
    renderActiveGroups();
    const groupRef = doc(db, "groups", groupId);
    unsubscribeGroup = onSnapshot(groupRef, snapshot => {
        if (groupId !== currentGroupId) return;
        if (!snapshot.exists()) {
            $("group-area").hidden = true;
            setStatus("找不到這個訂餐團", true);
            return;
        }
        currentGroup = { id: snapshot.id, ...snapshot.data() };
        venues = resolveVenues(currentGroup);
        if (!venues.length) {
            $("group-area").hidden = true;
            return setStatus("目前訂餐團沒有可用的餐廳菜單", true);
        }
        if (cart.length === 0 && !editingOrderId) {
            const previous = loadCart(groupId);
            cart = Array.isArray(previous) ? previous.map(asCartItem).filter(Boolean) : [];
        }
        renderGroup();
        setStatus("Firebase 已連線，訂單即時同步中");
        if (isOwner() && currentGroup.status === "open") publishOldGroupIfNeeded(groupId);
        if (!unsubscribeOrders) {
            unsubscribeOrders = onSnapshot(collection(db, "groups", groupId, "orders"), result => {
                if (groupId !== currentGroupId) return;
                orders = result.docs.map(value => ({ id: value.id, ...value.data() }));
                orders.sort((a, b) => (a.createdAt?.toMillis() || 0) - (b.createdAt?.toMillis() || 0));
                $("group-sync").textContent = `此訂餐團目前共有 ${orders.length} 筆訂單，Firebase 即時同步中`;
                if (editingOrderId && !orders.some(value => value.id === editingOrderId)) cancelEditing();
                renderOrders();
            }, error => setStatus("訂單讀取失敗：" + error.message, true));
        }
    }, error => setStatus("訂餐團讀取失敗：" + error.message, true));
}

function renderGroup() {
    if (!currentGroup || !venues.length) return;
    $("group-area").hidden = false;
    $("group-title").textContent = "目前訂餐：" + venues.map(value => value.name).join(" ＋ ");
    $("group-code").textContent = `本次訂餐團號：${currentGroupId}（不同手機／網頁的團號需相同）`;
    const groupStatus = $("group-status");
    const isOpen = currentGroup.status === "open";
    groupStatus.classList.toggle("status-open", isOpen);
    groupStatus.classList.toggle("status-closed", !isOpen);
    groupStatus.replaceChildren(makeIcon("status-dot"), document.createTextNode(isOpen ? " 訂餐進行中" : " 訂餐已結束"));
    for (const id of ["editMenuBtn", "closeGroupBtn", "clearOrdersBtn", "exportOrdersBtn"]) $(id).hidden = !isOwner();
    $("publishGroupBtn").hidden = !isOwner() || currentGroup.status !== "open";
    renderArchiveState();
    $("editMenuBtn").disabled = currentGroup.status !== "open";
    $("closeGroupBtn").textContent = currentGroup.status === "open" ? "結束訂餐" : "重新開放訂餐";
    if (currentGroup.status !== "open") {
        $("group-menu-editor").hidden = true;
        $("drink-customizer").hidden = true;
    }
    updateOrderForm();
    renderMenu();
    renderCart();
    renderOrders();
}

function openGroupMenuEditor() {
    if (!isOwner() || currentGroup.status !== "open") return;
    const container = $("group-menu-editor-content");
    container.replaceChildren();
    groupEditors = venues.map(venue => {
        const heading = node("h3", "", venue.name);
        const child = node("div");
        container.append(heading, child);
        return { venue, editor: makeEditor(child, venue) };
    });
    $("group-menu-editor").hidden = false;
    $("group-menu-editor").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function saveGroupMenu() {
    if (!isOwner() || currentGroup.status !== "open") return;
    let updated;
    try {
        updated = groupEditors.map(({ venue, editor }) => ({ ...venue, ...editor.collect() }));
    } catch (error) {
        return alert(error.message);
    }
    if (orders.length && !confirm("本團已有訂單。菜單改動不會重新計算舊訂單價格，仍要儲存嗎？")) return;
    const button = $("saveGroupMenuBtn");
    button.disabled = true;
    try {
        const isNew = Array.isArray(currentGroup.venues);
        const changes = isNew ? { venues: updated } : { restaurantName: updated[0].name, menu: updated[0].menu };
        const batch = writeBatch(db);
        batch.update(doc(db, "groups", currentGroupId), changes);
        batch.set(publicGroupRef(currentGroupId), {
            groupId: currentGroupId,
            ownerUid: currentUser.uid,
            venueNames: updated.map(value => value.name),
            publishedAt: serverTimestamp()
        });
        await batch.commit();
        $("group-menu-editor").hidden = true;
        alert("本團菜單已更新。永久餐廳庫不會跟著改動。");
    } catch (error) {
        console.error(error);
        alert("儲存本團菜單失敗：" + error.message);
    } finally {
        button.disabled = false;
    }
}

function renderMenu() {
    const container = $("menu-list");
    container.replaceChildren();
    for (const venue of venues) {
        const block = node("section", "venue-block");
        block.appendChild(iconTextNode("h3", "", venue.kind === "drink" ? "cup" : "store", venue.name));
        for (const dish of venue.menu) {
            const row = node("div", "menu-item");
            const info = node("div", "menu-info");
            const priceText = venue.kind === "drink" && dish.sizePrices
                ? venue.sizes.filter(size => Object.hasOwn(dish.sizePrices, String(size.id))).map(size => `${size.name} ${money(dish.sizePrices[size.id])}`).join("／")
                : `基本價 ${money(dish.price)}`;
            info.append(node("strong", "", dish.name), node("span", "", `${priceText}${venue.kind === "drink" ? "，可選甜度、冰量與加料" : ""}`));
            const button = node("button", "", venue.kind === "drink" ? "自訂飲料" : "加入餐點");
            button.disabled = currentGroup.status !== "open";
            button.addEventListener("click", () => venue.kind === "drink" ? openDrinkCustomizer(venue.id, dish.id) : addMeal(venue, dish));
            row.append(info, button);
            block.appendChild(row);
        }
        container.appendChild(block);
    }
}

function buildCartItem(venue, dish, details = {}) {
    const availableSizes = venue.kind === "drink" && dish.sizePrices
        ? venue.sizes.filter(value => Object.hasOwn(dish.sizePrices, String(value.id)))
        : venue.sizes;
    const size = venue.kind === "drink" ? availableSizes.find(value => String(value.id) === String(details.sizeId)) ?? availableSizes[0] : null;
    if (venue.kind === "drink" && !size) throw new Error("該飲料沒有可使用的杯型");
    const toppings = venue.kind === "drink" ? venue.toppings.filter(value => (details.toppingIds ?? []).includes(String(value.id))).map(value => ({ id: String(value.id), name: String(value.name), price: Number(value.price) })) : [];
    const baseWithSize = size && dish.sizePrices ? Number(dish.sizePrices[size.id]) : Number(dish.price) + Number(size?.extra ?? 0);
    const total = baseWithSize + toppings.reduce((sum, item) => sum + Number(item.price), 0);
    return {
        venueId: venue.id,
        venueName: venue.name,
        kind: venue.kind,
        dishId: String(dish.id),
        name: dish.name,
        basePrice: Number(dish.price),
        unitPrice: total,
        price: total,
        quantity: Number(details.quantity ?? 1),
        sizeId: String(size?.id ?? ""),
        sizeName: String(size?.name ?? ""),
        sizeExtra: baseWithSize - Number(dish.price),
        sugar: venue.kind === "drink" ? String(details.sugar ?? venue.sugarLevels[0] ?? "") : "",
        ice: venue.kind === "drink" ? String(details.ice ?? venue.iceLevels[0] ?? "") : "",
        toppings,
        note: String(details.note ?? "")
    };
}

function pushCartItem(item) {
    if (currentGroup?.status !== "open") return;
    const key = cartKey(item);
    const existing = cart.find(entry => cartKey(entry) === key);
    if (existing) existing.quantity += item.quantity;
    else cart.push(item);
    saveCart();
    renderCart();
}

function addMeal(venue, dish) {
    pushCartItem(buildCartItem(venue, dish));
}

function fillSelect(select, options, makeLabel, chosen = null) {
    select.replaceChildren();
    options.forEach((value, index) => {
        const option = node("option", "", makeLabel(value));
        option.value = String(value.id ?? value);
        select.appendChild(option);
        if (chosen !== null && String(value.id ?? value) === String(chosen)) select.selectedIndex = index;
    });
}

function openDrinkCustomizer(venueId, dishId, cartIndex = null) {
    if (currentGroup?.status !== "open") return;
    const venue = venues.find(value => value.id === venueId);
    if (!venue || venue.kind !== "drink") return;
    const item = Number.isInteger(cartIndex) ? cart[cartIndex] : null;
    customizer = { venue, cartIndex };
    fillSelect($("drinkProductSelect"), venue.menu, dish => `${dish.name}（起價 ${money(dish.price)}）`, item?.dishId ?? dishId);
    fillSelect($("drinkSugarSelect"), venue.sugarLevels, value => value, item?.sugar ?? venue.sugarLevels[0]);
    updateDrinkVariationSelectors(item?.sizeId, item?.ice);
    $("drink-toppings").replaceChildren();
    venue.toppings.forEach(topping => {
        const label = node("label");
        const input = node("input");
        input.type = "checkbox";
        input.value = String(topping.id);
        input.checked = Boolean(item?.toppings?.some(value => String(value.id) === String(topping.id)));
        input.addEventListener("change", updateDrinkPricePreview);
        label.append(input, node("span", "", `${topping.name} +${money(topping.price)}`));
        $("drink-toppings").appendChild(label);
    });
    $("drinkQuantity").value = String(item?.quantity ?? 1);
    $("drinkNote").value = item?.note ?? "";
    $("confirmDrinkBtn").textContent = item ? "儲存飲料變更" : "加入購物車";
    $("drink-customizer").hidden = false;
    updateDrinkPricePreview();
    $("drink-customizer").scrollIntoView({ behavior: "smooth", block: "center" });
}

function updateDrinkVariationSelectors(preferredSize = null, preferredIce = null) {
    if (!customizer) return;
    const venue = customizer.venue;
    const dish = venue.menu.find(value => String(value.id) === $("drinkProductSelect").value);
    if (!dish) return;
    const sizes = dish.sizePrices ? venue.sizes.filter(size => Object.hasOwn(dish.sizePrices, String(size.id))) : venue.sizes;
    const iceLevels = Array.isArray(dish.allowedIce) ? venue.iceLevels.filter(ice => dish.allowedIce.includes(ice)) : venue.iceLevels;
    const existingSize = preferredSize ?? $("drinkSizeSelect").value;
    const existingIce = preferredIce ?? $("drinkIceSelect").value;
    fillSelect($("drinkSizeSelect"), sizes, size => dish.sizePrices ? `${size.name}（${money(dish.sizePrices[size.id])}）` : `${size.name}（+${money(size.extra)}）`, existingSize);
    fillSelect($("drinkIceSelect"), iceLevels, value => value, existingIce);
}

function readDrinkSelection() {
    if (!customizer) return null;
    const venue = customizer.venue;
    const dish = venue.menu.find(item => String(item.id) === $("drinkProductSelect").value);
    const quantity = Number($("drinkQuantity").value);
    if (!dish) throw new Error("請選擇飲料品項");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new Error("數量必須介於 1～99");
    return buildCartItem(venue, dish, {
        sizeId: $("drinkSizeSelect").value,
        sugar: $("drinkSugarSelect").value,
        ice: $("drinkIceSelect").value,
        toppingIds: [...$("drink-toppings").querySelectorAll('input[type="checkbox"]:checked')].map(value => value.value),
        quantity,
        note: $("drinkNote").value.trim()
    });
}

function updateDrinkPricePreview() {
    try {
        const item = readDrinkSelection();
        $("drinkPricePreview").textContent = `單杯 ${money(item.unitPrice)} × ${item.quantity} ＝ ${money(item.unitPrice * item.quantity)}`;
    } catch (error) {
        $("drinkPricePreview").textContent = error.message;
    }
}

function confirmDrink() {
    let item;
    try { item = readDrinkSelection(); } catch (error) { return alert(error.message); }
    const editingIndex = customizer.cartIndex;
    if (Number.isInteger(editingIndex)) {
        cart.splice(editingIndex, 1);
    }
    pushCartItem(item);
    customizer = null;
    $("drink-customizer").hidden = true;
}

function removeFromCart(index) {
    if (currentGroup?.status !== "open") return;
    const item = cart[index];
    if (!item) return;
    item.quantity--;
    if (item.quantity <= 0) cart.splice(index, 1);
    saveCart();
    renderCart();
}

function itemSpec(item) {
    if (item.kind !== "drink") return item.note ? `備註：${item.note}` : "";
    const pieces = [item.sizeName, item.sugar, item.ice, ...(item.toppings ?? []).map(value => `${value.name}+${money(value.price)}`)];
    if (item.note) pieces.push(`備註：${item.note}`);
    return pieces.filter(Boolean).join("／");
}

function renderCart() {
    const container = $("cart-list");
    container.replaceChildren();
    let total = 0;
    if (!cart.length) container.appendChild(node("li", "muted", "目前購物車沒有餐點"));
    cart.forEach((item, index) => {
        total += item.unitPrice * item.quantity;
        const li = node("li", "list-item-row");
        const text = node("div");
        text.append(node("strong", "", `${item.venueName}／${item.name} × ${item.quantity} ＝ ${money(item.unitPrice * item.quantity)}`));
        if (itemSpec(item)) text.appendChild(node("p", "muted small", itemSpec(item)));
        const actions = node("div", "actions");
        if (item.kind === "drink") {
            const change = node("button", "secondary small-btn", "修改規格／品項");
            change.disabled = currentGroup?.status !== "open";
            change.addEventListener("click", () => openDrinkCustomizer(item.venueId, item.dishId, index));
            actions.appendChild(change);
        }
        const minus = node("button", "secondary small-btn", "減少一份");
        minus.disabled = currentGroup?.status !== "open";
        minus.addEventListener("click", () => removeFromCart(index));
        actions.appendChild(minus);
        li.append(text, actions);
        container.appendChild(li);
    });
    $("totalPrice").textContent = `個人總金額：${money(total)}`;
}

function beginEditOrder(orderId) {
    const order = orders.find(value => value.id === orderId);
    if (!order || order.uid !== currentUser?.uid || currentGroup?.status !== "open") return alert("目前無法修改這筆訂單");
    if (savingOrder) return;
    if (cart.length && !confirm("現有購物車將改為這筆訂單的內容，確定繼續？")) return;
    const restored = Array.isArray(order.items) ? order.items.map(asCartItem) : [];
    if (!restored.length || restored.some(value => !value)) return alert("原訂單部分菜單已不存在，暫時無法直接修改，請洽團主。");
    editingOrderId = orderId;
    cart = restored;
    $("customerName").value = order.name;
    saveCart();
    renderCart();
    updateOrderForm();
    $("submit-area").scrollIntoView({ behavior: "smooth", block: "center" });
}

function cancelEditing() {
    editingOrderId = null;
    cart = [];
    $("customerName").value = "";
    saveCart();
    renderCart();
    updateOrderForm();
}

async function submitOrder() {
    const name = $("customerName").value.trim();
    if (!name) return alert("請輸入姓名");
    if (!currentUser || currentGroup?.status !== "open") return alert("訂餐團尚未開放點餐");
    if (!cart.length) return alert("請先選擇餐點");
    if (cart.length > 20) return alert("每筆訂單最多 20 種不同餐點／規格");
    if (savingOrder) return;
    const groupId = currentGroupId;
    const orderId = editingOrderId;
    if (orderId) {
        const original = orders.find(value => value.id === orderId);
        if (!original || original.uid !== currentUser.uid) return alert("找不到可以修改的原訂單");
    }
    savingOrder = true;
    updateOrderForm();
    try {
        const items = cart.map(value => ({ ...value, toppings: value.toppings.map(t => ({ ...t })) }));
        if (orderId) {
            await updateDoc(doc(db, "groups", groupId, "orders", orderId), { name, items });
        } else {
            await addDoc(collection(db, "groups", groupId, "orders"), { uid: currentUser.uid, name, items, createdAt: serverTimestamp() });
        }
        if (currentGroupId === groupId) {
            cancelEditing();
            $("order-feedback").hidden = false;
            $("order-feedback").textContent = orderId
                ? "訂單修改成功！已送出的餐點與金額可在下方「我的已送出訂單」查看。"
                : "訂單已成功送到 Firebase！購物車已清空以避免重複下單，請在下方查看「我的已送出訂單」。";
            $("my-orders").scrollIntoView({ behavior: "smooth", block: "start" });
        }
    } catch (error) {
        console.error(error);
        alert("儲存訂單失敗：" + error.message);
    } finally {
        savingOrder = false;
        updateOrderForm();
    }
}

async function cancelOwnOrder(orderId) {
    const order = orders.find(value => value.id === orderId);
    if (!order || order.uid !== currentUser?.uid || currentGroup?.status !== "open") return alert("目前無法取消這筆訂單");
    if (deletingOrderIds.has(orderId) || !confirm(`確定取消「${order.name}」的訂單嗎？`)) return;
    deletingOrderIds.add(orderId);
    renderOrders();
    try {
        await deleteDoc(doc(db, "groups", currentGroupId, "orders", orderId));
        if (editingOrderId === orderId) cancelEditing();
    } catch (error) {
        alert("取消訂單失敗：" + error.message);
    } finally {
        deletingOrderIds.delete(orderId);
        renderOrders();
    }
}

function normalizeOrderItem(item, venueList = venues, group = currentGroup) {
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice ?? item.price);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || !isValidMoney(unitPrice)) return null;
    const venueId = String(item.venueId ?? "legacy");
    const venue = venueList.find(v => v.id === venueId);
    return {
        venueId,
        venueName: String(item.venueName ?? venue?.name ?? group?.restaurantName ?? "舊版餐廳"),
        kind: String(item.kind ?? "meal"),
        dishId: String(item.dishId ?? item.id ?? ""),
        name: String(item.name ?? ""),
        unitPrice,
        quantity,
        sizeId: String(item.sizeId ?? ""),
        sizeName: String(item.sizeName ?? ""),
        sugar: String(item.sugar ?? ""),
        ice: String(item.ice ?? ""),
        toppings: Array.isArray(item.toppings) ? item.toppings : [],
        note: String(item.note ?? "")
    };
}

function collectSummary(orderList = orders, venueList = venues, group = currentGroup) {
    const summary = new Map();
    const venueTotals = new Map();
    let grandTotal = 0;
    let totalQuantity = 0;
    for (const order of orderList) {
        if (!Array.isArray(order.items)) continue;
        for (const raw of order.items) {
            const item = normalizeOrderItem(raw, venueList, group);
            if (!item) continue;
            const subtotal = item.unitPrice * item.quantity;
            grandTotal += subtotal;
            totalQuantity += item.quantity;
            venueTotals.set(item.venueId, (venueTotals.get(item.venueId) ?? 0) + subtotal);
            const key = cartKey(item);
            if (!summary.has(key)) summary.set(key, { ...item, quantity: 0, subtotal: 0 });
            const entry = summary.get(key);
            entry.quantity += item.quantity;
            entry.subtotal += subtotal;
        }
    }
    return { summary, venueTotals, grandTotal, totalQuantity };
}

function renderMyOrders() {
    const container = $("my-order-list");
    container.replaceChildren();
    const mine = orders.filter(order => order.uid === currentUser?.uid);
    if (!mine.length) {
        container.appendChild(node("li", "muted", `這個瀏覽器帳號尚未送出訂單。其他手機或朋友已送出的 ${orders.length} 筆團體訂單，請往下看「所有人的團體訂單紀錄」。`));
        return;
    }
    mine.forEach(order => {
        const items = Array.isArray(order.items) ? order.items.map(value => normalizeOrderItem(value)).filter(Boolean) : [];
        const total = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
        const li = node("li", "my-order-card");
        li.appendChild(node("strong", "", `${order.name}｜已送出 ${money(total)}`));
        for (const item of items) {
            li.appendChild(node("p", "small", `${item.venueName}／${item.name} × ${item.quantity}　${money(item.unitPrice * item.quantity)}${itemSpec(item) ? `（${itemSpec(item)}）` : ""}`));
        }
        if (currentGroup?.status === "open") {
            const actions = node("div", "actions");
            const edit = node("button", "secondary small-btn", "修改這筆訂單");
            const remove = node("button", "danger small-btn", "取消這筆訂單");
            remove.disabled = deletingOrderIds.has(order.id);
            edit.addEventListener("click", () => beginEditOrder(order.id));
            remove.addEventListener("click", () => cancelOwnOrder(order.id));
            actions.append(edit, remove);
            li.appendChild(actions);
        }
        container.appendChild(li);
    });
}

function renderOrders() {
    const list = $("order-list");
    const details = $("dish-summary");
    list.replaceChildren();
    details.replaceChildren();
    if (!orders.length) list.appendChild(node("li", "muted", "目前尚無訂單"));
    for (const order of orders) {
        const entries = Array.isArray(order.items) ? order.items.map(raw => normalizeOrderItem(raw)).filter(Boolean) : [];
        const subtotal = entries.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
        const li = node("li");
        li.appendChild(node("strong", "", `${order.name}：${money(subtotal)}`));
        for (const item of entries) {
            const description = `${item.venueName}／${item.name} × ${item.quantity}　${money(item.unitPrice * item.quantity)}`;
            li.appendChild(node("p", "small", description + (itemSpec(item) ? `（${itemSpec(item)}）` : "")));
        }
        if (currentGroup?.status === "open" && currentUser?.uid === order.uid) {
            const buttons = node("div", "actions");
            const edit = node("button", "secondary small-btn", "修改訂單");
            const cancel = node("button", "danger small-btn", "取消訂單");
            cancel.disabled = deletingOrderIds.has(order.id);
            edit.addEventListener("click", () => beginEditOrder(order.id));
            cancel.addEventListener("click", () => cancelOwnOrder(order.id));
            buttons.append(edit, cancel);
            li.appendChild(buttons);
        }
        list.appendChild(li);
    }
    const { summary, venueTotals, grandTotal } = collectSummary();
    for (const venue of venues) {
        const section = node("section", "summary-section");
        section.appendChild(node("h4", "", `${venue.name}　小計 ${money(venueTotals.get(venue.id) ?? 0)}`));
        for (const item of summary.values()) {
            if (item.venueId !== venue.id) continue;
            const line = node("div", "summary-line");
            const label = `${item.name}${itemSpec(item) ? `（${itemSpec(item)}）` : ""} × ${item.quantity}`;
            line.append(node("span", "", label), node("strong", "", money(item.subtotal)));
            section.appendChild(line);
        }
        if (![...summary.values()].some(item => item.venueId === venue.id)) section.appendChild(node("p", "muted", "尚無訂單"));
        details.appendChild(section);
    }
    $("groupTotal").textContent = `團體總金額：${money(grandTotal)}`;
    renderMyOrders();
}

function taipeiDate(timestamp) {
    if (!timestamp || typeof timestamp.toDate !== "function") return "時間未提供";
    return timestamp.toDate().toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false });
}

function historyRefFor(archiveId, ownerUid = currentUser?.uid) {
    return doc(db, "users", ownerUid, "histories", archiveId);
}

function renderArchiveState() {
    const message = $("archive-status");
    const retry = $("retryArchiveBtn");
    const close = $("closeGroupBtn");
    if (!currentGroup || !isOwner()) {
        retry.hidden = true;
        message.hidden = true;
        return;
    }
    const closed = currentGroup.status === "closed";
    const archiveId = currentGroup.archiveId;
    const saved = !!archiveId && savedHistoryIds.has(archiveId);
    const pending = closed && !!archiveId && !saved;
    retry.hidden = !pending || archiveSaving;
    retry.disabled = archiveSaving || statusBusy;
    close.disabled = statusBusy || archiveSaving || pending;
    message.hidden = !closed;
    if (closed) {
        message.dataset.saved = String(saved);
        message.textContent = archiveSaving
            ? "結單完成，正在保存歷史明細…"
            : saved
                ? "已保存結單歷史。可在上方「我的歷史訂單」查看日期、店家及明細。"
                : pending
                    ? "已停止訂餐，但歷史尚未保存。請按「補存本次結單歷史」，完成後才能重新開放。"
                    : "這是舊版已結束的訂餐團。若要建立歷史，請重新開放後再按結束訂餐。";
    }
    $("clearOrdersBtn").disabled = statusBusy || archiveSaving ||
        (closed && (!archiveId || !saved));
}

function prepareArchiveSnapshot(groupData, orderDocs) {
    const venueList = resolveVenues(groupData);
    const snapshotOrders = orderDocs.map(order => {
        const data = order.data();
        return {
            id: order.id,
            uid: String(data.uid ?? ""),
            name: String(data.name ?? ""),
            items: Array.isArray(data.items) ? data.items : [],
            createdAt: data.createdAt ?? null
        };
    });
    snapshotOrders.sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
    const { grandTotal, totalQuantity, venueTotals } = collectSummary(snapshotOrders, venueList, groupData);
    return {
        ownerUid: groupData.ownerUid,
        groupId: groupData.id,
        venues: venueList,
        orders: snapshotOrders,
        grandTotal,
        totalQuantity,
        venueTotals: venueList.map(venue => ({
            venueId: venue.id,
            venueName: venue.name,
            subtotal: venueTotals.get(venue.id) ?? 0
        })),
        closedAt: groupData.closedAt,
        savedAt: serverTimestamp()
    };
}

async function archiveCurrentClosedGroup(groupId, archiveId) {
    if (!currentUser || archiveSaving) return;
    archiveSaving = true;
    renderArchiveState();
    try {
        const groupSnapshot = await getDocFromServer(doc(db, "groups", groupId));
        if (!groupSnapshot.exists()) throw new Error("找不到訂餐團");
        const groupData = { id: groupSnapshot.id, ...groupSnapshot.data() };
        if (groupData.ownerUid !== currentUser.uid || groupData.status !== "closed" || groupData.archiveId !== archiveId || !groupData.closedAt) {
            throw new Error("結單狀態或歷史編號不一致，請重新整理網頁");
        }
        const archiveRef = historyRefFor(archiveId);
        const oldSnapshot = await getDocFromServer(archiveRef);
        if (oldSnapshot.exists()) {
            savedHistoryIds.add(archiveId);
            return;
        }
        const orderSnapshot = await getDocsFromServer(collection(db, "groups", groupId, "orders"));
        if (orderSnapshot.size > 250) throw new Error("本次訂單超過 250 筆，請先匯出 CSV 備份並改用分批歸檔方案");
        const record = prepareArchiveSnapshot(groupData, orderSnapshot.docs);
        const estimatedBytes = new TextEncoder().encode(JSON.stringify({
            venues: record.venues,
            orders: record.orders,
            venueTotals: record.venueTotals
        })).length;
        if (estimatedBytes > 700000) throw new Error("歷史明細超過單筆資料大小限制，請先匯出 CSV 備份");
        await setDoc(archiveRef, record);
        savedHistoryIds.add(archiveId);
        setStatus("已結束訂餐，歷史明細已保存");
    } catch (error) {
        console.error(error);
        alert("訂餐已結束，但歷史保存尚未完成：" + error.message + "。請在團主畫面點選「補存本次結單歷史」。");
    } finally {
        archiveSaving = false;
        renderArchiveState();
        if (currentGroupId === groupId && currentGroup?.status === "closed") renderGroup();
    }
}

function appendHistoryDetails(container, record) {
    const items = Array.isArray(record.orders) ? record.orders : [];
    if (!items.length) container.appendChild(node("p", "muted", "這次結單沒有訂單。"));
    for (const order of items) {
        const entry = node("article", "history-order");
        const orderItems = Array.isArray(order.items)
            ? order.items.map(raw => normalizeOrderItem(raw, record.venues ?? [], record)).filter(Boolean)
            : [];
        const orderTotal = orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
        entry.appendChild(node("strong", "", `${order.name}　${money(orderTotal)}`));
        entry.appendChild(node("p", "muted small", `下單：${taipeiDate(order.createdAt)}`));
        for (const item of orderItems) {
            entry.appendChild(node("p", "small", `${item.venueName}／${item.name} × ${item.quantity}　${money(item.unitPrice * item.quantity)}${itemSpec(item) ? `（${itemSpec(item)}）` : ""}`));
        }
        container.appendChild(entry);
    }
    container.appendChild(node("h4", "", "各店家小計"));
    const totals = node("div", "history-breakdown");
    for (const venue of record.venueTotals ?? []) {
        const line = node("div");
        line.append(node("span", "", venue.venueName), node("strong", "", money(venue.subtotal)));
        totals.appendChild(line);
    }
    container.appendChild(totals);
    container.appendChild(node("h4", "", `總份數：${record.totalQuantity ?? 0}　總金額：${money(record.grandTotal ?? 0)}`));
}

function exportHistory(record) {
    const rows = [
        ["歷史訂單", record.groupId],
        ["結單日期", taipeiDate(record.closedAt)],
        ["店家", (record.venues ?? []).map(v => v.name).join("＋")],
        [],
        ["姓名", "下單時間", "店家", "品項", "規格／加料／備註", "單價", "數量", "小計"]
    ];
    for (const order of record.orders ?? []) {
        for (const raw of order.items ?? []) {
            const item = normalizeOrderItem(raw, record.venues ?? [], record);
            if (!item) continue;
            rows.push([order.name, taipeiDate(order.createdAt), item.venueName, item.name, itemSpec(item), item.unitPrice, item.quantity, item.unitPrice * item.quantity]);
        }
    }
    rows.push([], ["各店家小計"]);
    for (const venue of record.venueTotals ?? []) rows.push([venue.venueName, venue.subtotal]);
    rows.push([], ["總份數", record.totalQuantity], ["總金額", record.grandTotal]);
    const csv = "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = node("a");
    anchor.href = url;
    anchor.download = `歷史訂單_${record.groupId}_${record.id}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderHistory() {
    const container = $("history-list");
    container.replaceChildren();
    $("history-section").hidden = !currentUser;
    if (!historyLoaded) {
        container.appendChild(node("p", "muted", "正在讀取歷史訂單…"));
        return;
    }
    if (!historyRecords.length) {
        container.appendChild(node("p", "muted", "目前還沒有歷史訂單。團主結束訂餐後就會自動新增紀錄。"));
        return;
    }
    for (const record of historyRecords) {
        const card = node("details", "history-card");
        const top = node("summary");
        const heading = node("div", "history-head");
        heading.append(
            node("strong", "", (record.venues ?? []).map(v => v.name).join("＋") || "已結束的訂餐團"),
            node("span", "muted", `結單日期：${taipeiDate(record.closedAt)}（台灣時間）`),
            node("span", "muted", `${(record.orders ?? []).length} 筆訂單・${record.totalQuantity ?? 0} 份餐點`)
        );
        top.append(heading, node("strong", "history-value", money(record.grandTotal ?? 0)));
        const content = node("div", "history-body");
        appendHistoryDetails(content, record);
        const actions = node("div", "actions");
        const exportButton = node("button", "secondary small-btn", "匯出這筆歷史 CSV");
        exportButton.type = "button";
        exportButton.addEventListener("click", () => exportHistory(record));
        actions.appendChild(exportButton);
        content.appendChild(actions);
        card.append(top, content);
        container.appendChild(card);
    }
}

function csvCell(value) {
    let text = String(value ?? "");
    if (/^\s*[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
}

function exportOrders() {
    if (!isOwner()) return alert("只有團主可以匯出訂單");
    if (!orders.length) return alert("目前沒有訂單");
    const rows = [
        ["訂餐團", currentGroupId],
        ["餐廳", venues.map(value => value.name).join("＋")],
        ["狀態", currentGroup.status === "open" ? "進行中" : "已結束"],
        [],
        ["訂單 ID", "姓名", "店家", "餐點", "規格／冰糖／加料／備註", "單價", "數量", "小計", "下單時間"]
    ];
    for (const order of orders) {
        if (!Array.isArray(order.items)) continue;
        for (const raw of order.items) {
            const item = normalizeOrderItem(raw);
            if (!item) continue;
            rows.push([
                order.id, order.name, item.venueName, item.name, itemSpec(item),
                item.unitPrice, item.quantity, item.unitPrice * item.quantity,
                order.createdAt?.toDate?.().toLocaleString("zh-TW") ?? ""
            ]);
        }
    }
    const { summary, venueTotals, grandTotal, totalQuantity } = collectSummary();
    rows.push([], ["餐點統整"], ["店家", "餐點", "規格", "單價", "總份數", "小計"]);
    for (const item of summary.values()) rows.push([item.venueName, item.name, itemSpec(item), item.unitPrice, item.quantity, item.subtotal]);
    rows.push([], ["各店家小計"]);
    for (const venue of venues) rows.push([venue.name, venueTotals.get(venue.id) ?? 0]);
    rows.push([], ["總份數", totalQuantity], ["團體總金額", grandTotal]);
    const csv = "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = node("a");
    anchor.href = url;
    anchor.download = `團體訂餐_${new Date().toLocaleDateString("sv-SE")}_${currentGroupId}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyGroupLink() {
    if (!currentGroupId) return;
    const link = getGroupUrl();
    try {
        await navigator.clipboard.writeText(link);
        alert("訂餐連結已複製");
    } catch (error) {
        prompt("請複製訂餐連結：", link);
    }
}

async function toggleGroupStatus() {
    if (!isOwner() || statusBusy || archiveSaving) return;
    if (currentGroup.status === "closed") {
        if (currentGroup.archiveId && !savedHistoryIds.has(currentGroup.archiveId)) {
            alert("請先補存這次結單的歷史紀錄，再重新開放訂餐");
            return;
        }
        if (!confirm("確定重新開放訂餐嗎？先前保存的歷史不會改變。")) return;
        statusBusy = true;
        renderArchiveState();
        try {
            const batch = writeBatch(db);
            batch.update(doc(db, "groups", currentGroupId), { status: "open" });
            batch.set(publicGroupRef(currentGroupId), publicGroupData());
            await batch.commit();
        } catch (error) {
            alert("重新開放失敗：" + error.message);
        } finally {
            statusBusy = false;
            renderArchiveState();
        }
        return;
    }
    if (!confirm("確定結束訂餐並保存當下全部訂單及日期嗎？")) return;
    const groupId = currentGroupId;
    const archiveId = doc(collection(db, "users", currentUser.uid, "histories")).id;
    statusBusy = true;
    renderArchiveState();
    try {
        const registry = await getDocFromServer(publicGroupRef(groupId));
        const batch = writeBatch(db);
        batch.update(doc(db, "groups", groupId), {
            status: "closed",
            archiveId,
            closedAt: serverTimestamp()
        });
        if (registry.exists()) batch.delete(publicGroupRef(groupId));
        await batch.commit();
        statusBusy = false;
        await archiveCurrentClosedGroup(groupId, archiveId);
    } catch (error) {
        alert("結束訂餐失敗：" + error.message);
    } finally {
        statusBusy = false;
        renderArchiveState();
    }
}

async function clearOrders() {
    if (!isOwner()) return;
    if (!orders.length) return alert("目前沒有訂單");
    if (currentGroup?.status === "closed" && (!currentGroup.archiveId || !savedHistoryIds.has(currentGroup.archiveId))) {
        return alert("本次結單歷史尚未保存，暫時不能清空訂單");
    }
    if (!confirm("確定清空這個團體全部訂單？已保存的歷史紀錄仍會保留。")) return;
    const button = $("clearOrdersBtn");
    button.disabled = true;
    try {
        for (const order of [...orders]) {
            await deleteDoc(doc(db, "groups", currentGroupId, "orders", order.id));
        }
        alert("已清空團體訂單");
    } catch (error) {
        alert("部分訂單可能未刪除：" + error.message);
    } finally {
        button.disabled = false;
    }
}

$("newRestaurantBtn").addEventListener("click", () => openCatalogEditor());
$("importRestaurantBtn").addEventListener("click", () => {
    openCatalogEditor();
    $("restaurantJsonFile").click();
});
$("restaurantJsonFile").addEventListener("change", importRestaurantJson);
$("saveRestaurantBtn").addEventListener("click", saveRestaurant);
$("cancelRestaurantBtn").addEventListener("click", closeCatalogEditor);
$("mealRestaurantSelect").addEventListener("change", renderRestaurantSelectors);
$("drinkRestaurantSelect").addEventListener("change", renderRestaurantSelectors);
$("createGroupBtn").addEventListener("click", createGroup);
$("showDirectoryBtn").addEventListener("click", showDirectory);
$("lastGroupBtn").addEventListener("click", () => {
    const id = localStorage.getItem("lastGroupId");
    if (id) enterGroup(id);
});
$("publishGroupBtn").addEventListener("click", () => publishCurrentGroup(true));
$("editMenuBtn").addEventListener("click", openGroupMenuEditor);
$("saveGroupMenuBtn").addEventListener("click", saveGroupMenu);
$("cancelGroupMenuBtn").addEventListener("click", () => { $("group-menu-editor").hidden = true; });
$("drinkProductSelect").addEventListener("change", () => {
    updateDrinkVariationSelectors();
    updateDrinkPricePreview();
});
for (const id of ["drinkSizeSelect", "drinkSugarSelect", "drinkIceSelect", "drinkQuantity", "drinkNote"]) {
    $(id).addEventListener("input", updateDrinkPricePreview);
    $(id).addEventListener("change", updateDrinkPricePreview);
}
$("confirmDrinkBtn").addEventListener("click", confirmDrink);
$("cancelDrinkBtn").addEventListener("click", () => { $("drink-customizer").hidden = true; customizer = null; });
$("submitOrderBtn").addEventListener("click", submitOrder);
$("cancelEditBtn").addEventListener("click", cancelEditing);
$("copyLinkBtn").addEventListener("click", copyGroupLink);
$("closeGroupBtn").addEventListener("click", toggleGroupStatus);
$("retryArchiveBtn").addEventListener("click", () => {
    if (!isOwner() || currentGroup?.status !== "closed" || !currentGroup.archiveId) return;
    archiveCurrentClosedGroup(currentGroupId, currentGroup.archiveId);
});
$("clearOrdersBtn").addEventListener("click", clearOrders);
$("exportOrdersBtn").addEventListener("click", exportOrders);
renderLibrary();
renderActiveGroups();
updateOrderForm();

onAuthStateChanged(auth, async user => {
    if (!user) {
        setStatus("正在匿名登入 Firebase...");
        try {
            await signInAnonymously(auth);
        } catch (error) {
            console.error(error);
            setStatus("Firebase 登入失敗：" + error.message, true);
        }
        return;
    }
    if (currentUser?.uid === user.uid) return;
    currentUser = user;
    setStatus("Firebase 已連線");
    historyLoaded = false;
    renderHistory();
    if (unsubscribeHistory) unsubscribeHistory();
    unsubscribeHistory = onSnapshot(collection(db, "users", user.uid, "histories"), snapshot => {
        historyLoaded = true;
        historyRecords = snapshot.docs.map(value => ({ id: value.id, ...value.data() }));
        historyRecords.sort((a, b) => (b.closedAt?.toMillis?.() || 0) - (a.closedAt?.toMillis?.() || 0));
        savedHistoryIds.clear();
        for (const record of historyRecords) savedHistoryIds.add(record.id);
        renderHistory();
        renderArchiveState();
    }, error => {
        historyLoaded = true;
        setStatus("歷史訂單讀取失敗：" + error.message, true);
        renderHistory();
    });
    if (unsubscribeRestaurants) unsubscribeRestaurants();
    unsubscribeRestaurants = onSnapshot(
        collection(db, "restaurants"),
        snapshot => {
            restaurants = snapshot.docs.map(value => ({ id: value.id, ...value.data() }));
            renderLibrary();
        },
        error => setStatus("讀取永久菜單失敗：" + error.message, true)
    );
    listenForActiveGroups();
    if (startupGroupId && !currentGroupId) {
        autoJoinEnabled = false;
        enterGroup(startupGroupId);
    }
});
