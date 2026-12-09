"use strict";

window.Bugtrack = (() => {
    const roles = { Manager: "Руководитель", Tester: "Тестировщик", Developer: "Разработчик" };
    const statuses = { New: "Новый", InProgress: "В работе", UnderReview: "На проверке", UnderRevision: "На доработке", Closed: "Закрыт" };
    const priorities = { Low: "Низкий", Medium: "Средний", High: "Высокий", Critical: "Критический" };
    const params = new URLSearchParams(location.search);
    const projectId = params.get("project");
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
    const projectPath = `/api/projects/${encodeURIComponent(projectId || "")}`;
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
    let avatarUrl = null;
    async function renderUser(user, reloadAvatar = false) {
        document.querySelectorAll(".user-name, .profile-title").forEach(node => node.textContent = user.name);
        const initials = user.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
        if ((!user.has_avatar || reloadAvatar) && avatarUrl) {
            URL.revokeObjectURL(avatarUrl);
            avatarUrl = null;
        }
        if (user.has_avatar && !avatarUrl) {
            try {
                avatarUrl = URL.createObjectURL(await request("/api/me/avatar", { blob: true }));
            } catch {
                avatarUrl = null;
            }
        }
        document.querySelectorAll(".user-menu .avatar, .profile-avatar").forEach(element => {
            element.replaceChildren();
            if (avatarUrl) {
                const image = document.createElement("img");
                image.src = avatarUrl;
                image.alt = "Аватар";
                image.onerror = () => element.textContent = initials;
                element.append(image);
            } else element.textContent = initials;
        });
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
        const profileLink = document.createElement("a");
        profileLink.className = "navigation-link";
        profileLink.href = "profile.html";
        profileLink.textContent = "Мой профиль";
        document.querySelector(".sidebar")?.append(profileLink);
        let project = null;
        if (document.body.dataset.page && !["support", "users", "profile"].includes(document.body.dataset.page)) {
            if (!projectId || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(projectId)) throw new Error("Откройте проект со страницы «Мои проекты».");
            project = await request(projectPath);
            document.querySelectorAll("[data-project-name], .current-project").forEach(node => node.textContent = project.name);
            const crumbs = document.querySelector(".breadcrumbs");
            if (crumbs) crumbs.textContent = `Рабочая область / ${project.name}`;
            document.querySelectorAll('a[href]').forEach(link => {
                const file = link.getAttribute("href").split("?")[0];
                if (["tickets.html", "members.html", "software.html", "create-ticket.html"].includes(file)) link.href = url(file);
            });
        }
        const label = document.querySelector(".user-info .muted");
        if (label) label.textContent = project ? roles[project.role] : user.system_role === "Admin" ? "Администратор системы" : "Пользователь";
        if (user.system_role === "Admin") {
            const usersLink = document.createElement("a");
            usersLink.className = "navigation-link";
            usersLink.href = "users.html";
            usersLink.textContent = "Пользователи";
            document.querySelector(".sidebar")?.append(usersLink);
        }
        if (project) {
            const controls = document.createElement("div");
            controls.className = "project-actions";
            controls.innerHTML = '<button class="text-button" type="button" id="leave-project">Покинуть проект</button>' +
                (project.role === "Manager" ? '<button class="text-button danger-button" type="button" id="delete-project">Удалить проект</button>' : "");
            document.querySelector(".sidebar").append(controls);
            action(controls.querySelector("#leave-project"), async () => {
                if (!confirm("Покинуть этот проект?")) return;
                await request(`${projectPath}/leave`, { method: "POST" });
                location.href = "projects.html";
            });
            action(controls.querySelector("#delete-project"), async () => {
                if (!confirm("Удалить проект вместе со всеми тикетами, вложениями и историей навсегда?")) return;
                await request(projectPath, { method: "DELETE" });
                location.href = "projects.html";
            });
        }
        initNotifications();
        return { user, project };
    }
    function initNotifications() {
        const menu = document.querySelector(".user-menu");
        if (!menu) return;
        const button = document.createElement("button");
        button.className = "text-button";
        button.textContent = "Уведомления";
        button.type = "button";
        menu.prepend(button);
        const modal = document.createElement("dialog");
        modal.className = "modal";
        modal.setAttribute("aria-label", "Уведомления");
        modal.innerHTML = '<div class="modal-heading"><h2>Уведомления</h2><button class="modal-close" type="button" aria-label="Закрыть">×</button></div><button class="text-button" id="read-all" type="button">Прочитать все</button><div id="notification-list"></div><div id="notification-pagination" class="inline-actions"></div>';
        document.body.append(modal);
        modal.querySelector(".modal-close").onclick = () => modal.close();
        let page = 1;
        const count = async () => {
            const data = await request("/api/notifications/unread-count");
            button.textContent = data.count ? `Уведомления (${data.count})` : "Уведомления";
        };
        const load = async () => {
            const data = await request(`/api/notifications?page=${page}&per_page=10`);
            const list = modal.querySelector("#notification-list");
            list.innerHTML = data.notifications.length ? "" : "<p>Уведомлений пока нет.</p>";
            data.notifications.forEach(item => {
                const row = document.createElement("article");
                row.className = "notification-item";
                row.innerHTML = `<p>${escape(item.text)}</p><small>${escape(date(item.created_at))}</small>`;
                const open = document.createElement("button");
                open.className = "text-button";
                open.textContent = item.is_read ? "Открыть" : "Прочитать";
                action(open, async () => {
                    if (!item.is_read) await request(`/api/notifications/${item.id}/read`, { method: "PATCH" });
                    if (item.project_id && item.ticket_id) location.href = url("ticket-manager.html", { project: item.project_id, ticket: item.ticket_id });
                    else if (item.support_message_id) location.href = "support.html";
                    else { await load(); await count(); }
                });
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
        action(button, async () => { modal.showModal(); await load(); await count(); }, "click");
        action(modal.querySelector("#read-all"), async () => { await request("/api/notifications/read-all", { method: "PATCH" }); await load(); await count(); });
        count().catch(() => { button.textContent = "Уведомления"; });
    }
    const ready = init().catch(error => { message(error.message, document.querySelector("main")); return null; });
    return { ready, request, action, message, escape, safeUrl, date, url, options, dialog, renderUser, projectId, ticketId, projectPath, roles, statuses, priorities };
})();
