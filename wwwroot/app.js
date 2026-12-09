"use strict";

window.Bugtrack = (() => {
    const roles = { Manager: "Руководитель", Tester: "Тестировщик", Developer: "Разработчик" };
    const statuses = { New: "Новый", InProgress: "В работе", UnderReview: "На проверке", UnderRevision: "На доработке", Closed: "Закрыт" };
    const priorities = { Low: "Низкий", Medium: "Средний", High: "Высокий", Critical: "Критический" };
    const params = new URLSearchParams(location.search);
    let projectId = params.get("project") || sessionStorage.getItem("current_project_id");
    const ticketId = params.get("ticket");
    const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
    const safeUrl = value => {
        try {
            const url = new URL(value);
            return ["http:", "https:"].includes(url.protocol) ? url.href : "";
        } catch { return ""; }
    };
    const date = value => value ? new Date(value).toLocaleString("ru-RU") : "Не указан";
    const url = (page, values = {}) => `${page}?${new URLSearchParams(Object.fromEntries(Object.entries({ project: projectId, ...values }).filter(([, value]) => value != null)))}`;
    let projectPath = `/api/projects/${encodeURIComponent(projectId || "")}`;
    function message(text, target = document.querySelector("dialog[open] form") || document.querySelector("dialog[open]") || document.querySelector("main"), error = true) {
        if (!target) return;
        let box = target.querySelector(":scope > .request-message");
        if (!box) {
            box = document.createElement("p");
            box.className = "request-message";
            target.prepend(box);
        }
        box.textContent = text;
        box.classList.toggle("request-error", error);
        box.setAttribute("role", error ? "alert" : "status");
        box.hidden = !text;
        if (error) box.scrollIntoView({ block: "nearest" });
    }
    async function request(path, { method = "GET", body, blob = false } = {}) {
        const headers = {};
        const token = sessionStorage.getItem("access_token");
        if (token) headers.Authorization = `Bearer ${token}`;
        if (body !== undefined && !(body instanceof FormData)) {
            headers["Content-Type"] = "application/json";
            body = JSON.stringify(body);
        }
        let response;
        try { response = await fetch(path, { method, headers, body, cache: "no-store" }); }
        catch { throw new Error("Не удалось связаться с сервером. Проверьте подключение и повторите попытку."); }
        if (response.status === 401 && !["/api/login", "/api/register"].includes(path)) {
            sessionStorage.removeItem("access_token");
            location.replace("index.html");
            throw new Error("Сессия истекла. Войдите снова.");
        }
        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            const errors = data.errors ? Object.values(data.errors).flat().join(" ") : "";
            throw new Error(data.message || errors || ({ 400: "Проверьте заполнение полей.", 401: "Неверная почта или пароль.", 403: "Недостаточно прав для этого действия.", 404: "Запись не найдена или у вас нет доступа.", 409: "Данные изменились или такая запись уже существует.", 413: "Файл слишком большой." })[response.status] || "Ошибка сервера. Повторите попытку позже.");
        }
        if (blob) return response.blob();
        if (response.status === 204) return null;
        return response.json();
    }
    function action(element, task, eventName = "click") {
        element?.addEventListener(eventName, async event => {
            event.preventDefault();
            if (element.dataset.busy) return;
            element.dataset.busy = "true";
            const buttons = element.matches("button") ? [element] : [...element.querySelectorAll('button[type="submit"]')];
            buttons.forEach(button => button.disabled = true);
            message("", element.matches("form") ? element : undefined);
            try { await task(event); }
            catch (error) { message(error.message, element.matches("form") && element.isConnected ? element : undefined); }
            finally {
                delete element.dataset.busy;
                buttons.forEach(button => button.disabled = false);
            }
        });
    }
    function options(select, items, first = "Выберите") {
        select.innerHTML = `<option value="">${escape(first)}</option>` + items.map(item => `<option value="${escape(item.id)}">${escape(item.name)}</option>`).join("");
    }
    function dialog(name, open) {
        const element = document.getElementById(`${name}-dialog`);
        document.querySelectorAll(`[data-close-${name}]`).forEach(button => button.onclick = () => element.close());
        if (open) { message("", element.querySelector("form") || element); element.showModal(); }
        return element;
    }
    const avatarUrls = new Map();
    const avatar = id => `<span class="avatar" data-avatar-id="${escape(id)}"><img src="/assets/no_avatar.jpg" alt="Аватар"></span>`;
    async function renderAvatars(target = document) {
        await Promise.all([...target.querySelectorAll("[data-avatar-id]")].map(async element => {
            const id = element.dataset.avatarId;
            if (!avatarUrls.has(id)) avatarUrls.set(id, request(`/api/users/${encodeURIComponent(id)}/avatar`, { blob: true })
                .then(blob => URL.createObjectURL(blob)).catch(() => null));
            const src = await avatarUrls.get(id);
            if (!element.isConnected) return;
            const img = element.querySelector("img");
            if (!img) return;
            img.onerror = () => { img.onerror = null; img.src = "/assets/no_avatar.jpg"; };
            img.src = src || "/assets/no_avatar.jpg";
        }));
    }
    async function renderUser(user, reloadAvatar = false) {
        document.querySelectorAll(".user-name, .profile-title").forEach(node => node.textContent = user.name);
        if (reloadAvatar && avatarUrls.has(user.id)) {
            const old = await avatarUrls.get(user.id);
            if (old) URL.revokeObjectURL(old);
            avatarUrls.delete(user.id);
        }
        document.querySelectorAll(".user-menu .avatar, .profile-avatar").forEach(element => {
            element.dataset.avatarId = user.id;
            element.innerHTML = '<img src="/assets/no_avatar.jpg" alt="Аватар">';
        });
        await renderAvatars();
    }
    window.addEventListener("pagehide", () => avatarUrls.forEach(promise => promise.then(src => { if (src) URL.revokeObjectURL(src); })));

    function renderSidebar(user, project, projects, page) {
        const sidebar = document.querySelector(".sidebar");
        if (!sidebar) return;
        const current = page === "create-ticket" || page.startsWith("ticket-") ? "tickets" : page;
        const navLink = (name, title, href) => `<a class="navigation-link${current === name ? " active" : ""}" href="${escape(href)}"${current === name ? ' aria-current="page"' : ""}>${title}</a>`;
        const projectLink = (name, title) => project ? navLink(name, title, url(name + ".html"))
            : `<span class="navigation-link navigation-disabled" aria-disabled="true">${title}</span>`;
        sidebar.innerHTML = `<a class="brand" href="projects.html"><span class="brand-icon">b</span><span>bugtrack</span></a>
            <p class="sidebar-label">РАБОЧАЯ ОБЛАСТЬ</p><nav aria-label="Рабочая область">
            ${navLink("projects", "Мои проекты", "projects.html")}${navLink("profile", "Мой профиль", "profile.html")}${navLink("support", "Поддержка", "support.html")}
            ${user.system_role === "Admin" ? navLink("users", "Пользователи", "users.html") : ""}</nav>
            <div class="sidebar-project"><label class="sidebar-label" for="sidebar-project">ТЕКУЩИЙ ПРОЕКТ</label>
            <select id="sidebar-project" ${projects.length ? "" : "disabled"}>${projects.length ? projects.map(item => `<option value="${escape(item.id)}" ${item.id === project?.id ? "selected" : ""}>${escape(item.name)}</option>`).join("") : '<option>Нет проектов</option>'}</select></div>
            <nav aria-label="Разделы проекта">${projectLink("tickets", "Тикеты")}${projectLink("software", "ПО проекта")}${projectLink("members", "Участники")}</nav>
            `;
        sidebar.querySelector("#sidebar-project").onchange = event => {
            sessionStorage.setItem("current_project_id", event.target.value);
            location.href = url("tickets.html", { project: event.target.value });
        };
    }

    async function init() {
        const form = document.getElementById("login-form");
        if (form) {
            let register = false;
            document.getElementById("auth-mode").onclick = event => {
                register = !register;
                document.getElementById("register-name-field").hidden = !register;
                document.getElementById("register-name").required = register;
                document.getElementById("password").autocomplete = register ? "new-password" : "current-password";
                document.querySelector(".login-submit").textContent = register ? "Зарегистрироваться" : "Войти";
                event.target.textContent = register ? "Уже есть аккаунт? Войти" : "Создать аккаунт";
                message("", form);
            };
            document.getElementById("toggle-password").onclick = event => {
                const input = document.getElementById("password");
                input.type = input.type === "password" ? "text" : "password";
                event.target.textContent = input.type === "password" ? "Показать" : "Скрыть";
                event.target.setAttribute("aria-pressed", String(input.type === "text"));
            };
            action(form, async () => {
                const credentials = { email: document.getElementById("email").value.trim(), password: document.getElementById("password").value };
                if (register) {
                    if (credentials.password.length < 8 || !/\p{L}/u.test(credentials.password) || !/\d/.test(credentials.password)) throw new Error("Пароль должен содержать минимум 8 символов, букву и цифру.");
                    await request("/api/register", { method: "POST", body: { ...credentials, name: document.getElementById("register-name").value.trim() } });
                    register = false;
                    document.getElementById("register-name-field").hidden = true;
                    document.getElementById("register-name").required = false;
                    document.querySelector(".login-submit").textContent = "Войти";
                    document.getElementById("auth-mode").textContent = "Создать аккаунт";
                    message("Аккаунт создан. Теперь войдите с этой почтой и паролем.", form, false);
                    return;
                }
                const data = await request("/api/login", { method: "POST", body: credentials });
                if (!data.access_token) throw new Error("Сервер не вернул токен входа.");
                sessionStorage.setItem("access_token", data.access_token);
                location.replace("projects.html");
            }, "submit");
            return null;
        }
        if (!sessionStorage.getItem("access_token")) {
            location.replace("index.html");
            return null;
        }
        document.querySelectorAll(".logout-link").forEach(link => link.onclick = event => {
            event.preventDefault();
            sessionStorage.removeItem("access_token");
            location.replace("index.html");
        });
        const user = await request("/api/me");
        await renderUser(user);
        const page = document.body.dataset.page || location.pathname.split("/").pop().replace(".html", "");
        const projectPage = ["tickets", "members", "software", "create-ticket"].includes(page) || page.startsWith("ticket-");
        const projects = await request("/api/projects");
        const requested = params.get("project");
        const findProject = id => projects.find(item => item.id.toLowerCase() === (id || "").toLowerCase());
        const explicit = findProject(requested);
        const project = explicit || findProject(sessionStorage.getItem("current_project_id")) || projects[0] || null;
        projectId = project?.id || null;
        projectPath = `/api/projects/${encodeURIComponent(projectId || "")}`;
        if (project) sessionStorage.setItem("current_project_id", project.id);
        else sessionStorage.removeItem("current_project_id");
        renderSidebar(user, project, projects, page);
        const label = document.querySelector(".user-info .muted");
        if (label) label.textContent = projectPage && project ? roles[project.role] : user.system_role === "Admin" ? "Администратор системы" : "Пользователь";
        if (projectPage) {
            if (requested && !explicit) throw new Error("Проект не найден или у вас нет доступа к нему.");
            if (!project) {
                const main = document.querySelector("main");
                main.innerHTML = '<div class="page-heading"><h1>Нет доступных проектов</h1></div><p>Создайте проект или попросите руководителя добавить вас в команду.</p><a class="button button-primary" href="projects.html">Мои проекты</a>';
                initNotifications(user);
                return null;
            }
            const address = new URL(location.href);
            address.searchParams.set("project", project.id);
            history.replaceState(null, "", address);
            document.querySelectorAll("[data-project-name]").forEach(node => node.textContent = project.name);
            const crumbs = document.querySelector(".breadcrumbs");
            if (crumbs) crumbs.textContent = `Рабочая область / ${project.name}`;
            document.querySelectorAll('a[href]').forEach(link => {
                const file = link.getAttribute("href").split("?")[0];
                if (["tickets.html", "members.html", "software.html", "create-ticket.html"].includes(file)) link.href = url(file);
            });
        }
        initNotifications(user);
        return { user, project, projects };
    }
    function initNotifications(user) {
        const menu = document.querySelector(".user-menu");
        if (!menu) return;
        const button = document.createElement("button");
        button.className = "text-button";
        button.textContent = "Уведомления";
        button.type = "button";
        menu.prepend(button);
        const modal = document.createElement("dialog");
        modal.className = "modal notifications-modal";
        modal.setAttribute("aria-label", "Уведомления");
        modal.innerHTML = '<div class="modal-heading"><h2>Уведомления</h2><button class="modal-close" type="button" aria-label="Закрыть">×</button></div><div class="inline-actions"><button class="button button-primary" id="read-all" type="button">Прочитать все</button><button class="button button-secondary" id="enable-notifications" type="button">Включить системные уведомления</button></div><p id="notification-permission" class="muted"></p><div id="notification-list"></div><div id="notification-pagination" class="inline-actions"></div>';
        document.body.append(modal);
        modal.querySelector(".modal-close").onclick = () => modal.close();
        let page = 1;
        let listGeneration = 0;
        let polling = false;
        const seenKey = `notification_seen_${user.id}`;
        const readSeen = () => { try { return new Set(JSON.parse(localStorage.getItem(seenKey) || "[]")); } catch { return new Set(); } };
        let seeded = false;
        async function openNotification(item) {
            if (!item.is_read) await request(`/api/notifications/${item.id}/read`, { method: "PATCH" });
            await load();
            await count();
            window.dispatchEvent(new Event("bugtrack-notifications-changed"));
            if (item.project_id && item.ticket_id) location.href = url("ticket-manager.html", { project: item.project_id, ticket: item.ticket_id });
            else if (item.support_message_id) {
                const message = await request(`/api/support/${item.support_message_id}`);
                location.href = `support.html?${new URLSearchParams({ chat: message.reply_to_id || message.id })}`;
            }
        }
        const count = async () => {
            const data = await request("/api/notifications/unread-count");
            button.textContent = data.count ? `Уведомления (${data.count})` : "Уведомления";
        };
        const load = async () => {
            const ownGeneration = ++listGeneration;
            const data = await request(`/api/notifications?page=${page}&per_page=10`);
            if (ownGeneration !== listGeneration) return;
            const list = modal.querySelector("#notification-list");
            list.innerHTML = data.notifications.length ? "" : "<p>Уведомлений пока нет.</p>";
            data.notifications.forEach(item => {
                const row = document.createElement("article");
                row.className = "notification-item" + (item.is_read ? "" : " notification-unread");
                row.innerHTML = `<span class="notification-status">${item.is_read ? "Прочитано" : "Не прочитано"}</span><p>${escape(item.text)}</p><small>${escape(date(item.created_at))}</small>`;
                const open = document.createElement("button");
                open.className = "button button-secondary";
                const linked = (item.project_id && item.ticket_id) || item.support_message_id;
                open.textContent = linked ? "Открыть" : item.is_read ? "Прочитано" : "Прочитать";
                open.disabled = !linked && item.is_read;
                open.type = "button";
                action(open, () => openNotification(item));
                row.append(open);
                list.append(row);
            });
            const pagination = modal.querySelector("#notification-pagination");
            pagination.replaceChildren();
            for (const [title, next, disabled] of [["Назад", page - 1, page <= 1], ["Далее", page + 1, page >= data.pagination.totalPages]]) {
                const control = document.createElement("button");
                control.type = "button";
                control.className = "text-button";
                control.textContent = title;
                control.disabled = disabled;
                action(control, async () => { page = next; await load(); });
                pagination.append(control);
            }
        };
        const permissionLabel = () => {
            const available = "Notification" in window && window.isSecureContext;
            modal.querySelector("#enable-notifications").disabled = !available || Notification.permission !== "default";
            modal.querySelector("#notification-permission").textContent = !available ? "Системные уведомления доступны в поддерживаемом браузере на localhost или HTTPS."
                : Notification.permission === "granted" ? "Системные уведомления включены. Оставьте сайт открытым во вкладке."
                : Notification.permission === "denied" ? "Уведомления заблокированы. Разрешите их в настройках сайта в браузере." : "Разрешите уведомления, чтобы получать сообщения вне окна сайта.";
        };
        async function poll() {
            if (polling || !sessionStorage.getItem("access_token")) return;
            polling = true;
            try {
                await count();
                const items = [];
                let next = 1;
                let total = 1;
                do {
                    const data = await request(`/api/notifications?is_read=false&page=${next}&per_page=100`);
                    items.push(...data.notifications);
                    total = data.pagination.totalPages;
                } while (++next <= total);
                const seen = readSeen();
                for (const item of items.slice().reverse()) {
                    if (seeded && !seen.has(item.id) && "Notification" in window && Notification.permission === "granted") {
                        try {
                            const notification = new Notification("Bugtrack", { body: item.text, tag: item.id, icon: "/assets/no_avatar.jpg" });
                            notification.onclick = () => {
                                window.focus();
                                notification.close();
                                openNotification(item).catch(error => message(error.message, modal));
                            };
                        } catch { }
                    }
                    seen.add(item.id);
                }
                localStorage.setItem(seenKey, JSON.stringify([...seen].slice(-1000)));
                seeded = true;
                if (modal.open) await load();
            } catch { }
            finally { polling = false; }
        }
        action(button, async () => { modal.showModal(); permissionLabel(); await load(); await count(); });
        action(modal.querySelector("#read-all"), async () => {
            await request("/api/notifications/read-all", { method: "PATCH" });
            await load(); await count();
            window.dispatchEvent(new Event("bugtrack-notifications-changed"));
        });
        action(modal.querySelector("#enable-notifications"), async () => {
            await Notification.requestPermission();
            setTimeout(permissionLabel, 0);
        });
        window.addEventListener("bugtrack-notifications-changed", () => { count().catch(() => {}); if (modal.open) load().catch(() => {}); });
        poll();
        setInterval(poll, 5000);
    }
    const ready = init().catch(error => { message(error.message, document.querySelector("main")); return null; });
    return { ready, avatar, renderAvatars, request, action, message, escape, safeUrl, date, url, options, dialog, renderUser, get projectId() { return projectId; }, ticketId, get projectPath() { return projectPath; }, roles, statuses, priorities };
})();
