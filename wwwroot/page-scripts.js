"use strict";

(async () => {
    const B = window.Bugtrack;
    const context = await B.ready;
    if (!context) return;
    const { request, action, message, escape: e, safeUrl, date, url, options, dialog, projectPath, ticketId, roles, statuses, priorities } = B;
    const { user, project } = context;
    const $ = id => document.getElementById(id);
    const value = id => $(id).value.trim();
    const manager = project?.role === "Manager";
    const reporter = manager || project?.role === "Tester";
    const page = document.body.dataset.page || location.pathname.split("/").pop().replace(".html", "");
    const link = (address, title) => safeUrl(address) ? `<a href="${e(safeUrl(address))}" target="_blank" rel="noopener noreferrer">${e(title)}</a>` : "";
    const field = (id, label, type = "text", required = false, content = "", max = 1000) => `<div class="form-field"><label for="${id}">${label}${required ? " *" : ""}</label>${type === "textarea" ? `<textarea id="${id}" rows="3" maxlength="${max}" ${required ? "required" : ""}>${e(content)}</textarea>` : `<input id="${id}" type="${type}" maxlength="${max}" value="${e(content)}" ${required ? "required" : ""}>`}</div>`;
    const button = (id, title, primary = false) => `<button id="${id}" class="button ${primary ? "button-primary" : "button-secondary"}" type="button">${title}</button>`;
    function pager(target, current, totalPages, load, compact = false) {
        target.replaceChildren();
        if (totalPages < 2 && !compact) return;
        totalPages = Math.max(1, totalPages);
        for (const [label, next, disabled] of [[compact ? "‹" : "← Назад", current - 1, current <= 1], [compact ? "›" : "Далее →", current + 1, current >= totalPages]]) {
            const control = document.createElement("button");
            control.type = "button";
            control.className = compact ? "text-button" : "button button-secondary";
            control.setAttribute("aria-label", next < current ? "Предыдущая страница" : "Следующая страница");
            control.textContent = label;
            control.disabled = disabled;
            action(control, () => load(next));
            target.append(control);
        }
        const text = document.createElement("span");
        text.textContent = compact ? String(current) : `${current} / ${totalPages}`;
        if (compact) text.className = "pagination-current";
        target.append(text);
    }
    const shortDate = value => value ? new Date(value).toLocaleDateString("ru-RU") : "—";
    const initials = name => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
    const ticketCount = async (path, filters = {}) => {
        const query = new URLSearchParams({ page_size: 1, ...filters });
        return (await request(`${path}/tickets?${query}`)).total;
    };
    async function projects() {
        const grid = document.querySelector(".projects-grid");
        let generation = 0;
        let refreshing = false;
        const load = async () => {
            const ownGeneration = ++generation;
            const items = await request("/api/projects");
            const cards = await Promise.all(items.map(async item => {
                const path = `/api/projects/${item.id}`;
                const [active, archived, closed, members] = await Promise.all([
                    ticketCount(path), ticketCount(path, { archived: true }),
                    ticketCount(path, { status: "Closed" }), request(`${path}/members`)
                ]);
                return `<article class="project-card">
                    <div class="project-card-heading"><span class="project-icon icon-purple">${e(initials(item.name))}</span>
                        <div><h2>${e(item.name)}</h2><p class="project-description">${e(item.description || "Без описания")}</p></div></div>
                    <p class="project-role">Ваша роль: <strong>${e(roles[item.role])}</strong></p>
                    <p class="project-product-link">${link(item.link, item.link)}</p>
                    <div class="project-card-footer"><span class="project-summary">${active + archived} тикетов · ${active - closed} активных · ${members.length} участников</span>
                        <div class="inline-actions">${item.role === "Manager" ? `<button class="text-button" type="button" data-edit-project="${e(item.id)}">Изменить проект</button>` : ""}
                        <a class="button button-secondary" href="${e(url("tickets.html", { project: item.id }))}">Открыть проект</a>
                        <button class="project-icon-button" type="button" data-leave-project="${e(item.id)}" title="Покинуть проект" aria-label="Покинуть проект"><img src="/assets/leave_icon.webp" alt=""></button>
                        ${item.role === "Manager" ? `<button class="project-icon-button danger-button" type="button" data-delete-project="${e(item.id)}" title="Удалить проект" aria-label="Удалить проект"><img src="/assets/delete_icon.jpg" alt=""></button>` : ""}</div></div></article>`;
            }));
            if (ownGeneration !== generation) return;
            grid.innerHTML = cards.join("") || '<p class="empty-state">Проектов пока нет. Создайте первый проект.</p>';
            grid.querySelectorAll("[data-leave-project], [data-delete-project]").forEach(control => action(control, async () => {
                const deleting = control.hasAttribute("data-delete-project");
                const id = deleting ? control.dataset.deleteProject : control.dataset.leaveProject;
                const item = items.find(item => item.id === id);
                if (!confirm(deleting ? `Удалить проект «${item.name}» вместе с тикетами и вложениями навсегда?` : `Покинуть проект «${item.name}»?`)) return;
                await request(`/api/projects/${id}${deleting ? "" : "/leave"}`, { method: deleting ? "DELETE" : "POST" });
                if (sessionStorage.getItem("current_project_id") === id) sessionStorage.removeItem("current_project_id");
                location.reload();
            }));
            grid.querySelectorAll("[data-edit-project]").forEach(control => action(control, () => {
                const item = items.find(item => item.id === control.dataset.editProject);
                $("project-form").dataset.edit = item.id;
                $("project-name").value = item.name;
                $("project-description").value = item.description;
                $("project-link").value = item.link;
                $("project-dialog-title").textContent = "Изменить проект";
                $("project-form").querySelector('[type="submit"]').textContent = "Сохранить";
                dialog("project", true);
            }));
        };
        action($("create-project"), () => {
            $("project-form").reset();
            delete $("project-form").dataset.edit;
            $("project-dialog-title").textContent = "Создать проект";
            $("project-form").querySelector('[type="submit"]').textContent = "Создать проект";
            message("", $("project-form"));
            dialog("project", true);
        });
        action($("project-form"), async () => {
            const editing = $("project-form").dataset.edit;
            const data = await request(editing ? `/api/projects/${editing}` : "/api/projects", { method: editing ? "PUT" : "POST", body: { name: value("project-name"), description: value("project-description"), link: value("project-link") } });
            dialog("project").close();
            if (!editing) location.href = url("tickets.html", { project: data.id });
            else await load();
        }, "submit");
        await load();
        const refresh = async () => {
            if (document.hidden || refreshing || document.querySelector("dialog[open]") || grid.querySelector('[data-busy="true"]')) return;
            refreshing = true;
            try { await load(); }
            catch { }
            finally { refreshing = false; }
        };
        setInterval(refresh, 5000);
        window.addEventListener("focus", refresh);
        document.addEventListener("visibilitychange", refresh);
    }
    async function software() {
        const list = $("software-list");
        let items = [];
        let editing = null;
        $("add-software").hidden = !manager;
        const load = async () => {
            items = await request(`${projectPath}/software`);
            const cards = await Promise.all(items.map(async item => {
                const [active, archived] = await Promise.all([
                    ticketCount(projectPath, { software_id: item.id }),
                    ticketCount(projectPath, { software_id: item.id, archived: true })
                ]);
                return `<article class="software-card"><div><h2>${e(item.name)}</h2>
                    <div class="software-details"><span class="version-badge">Версия ${e(item.version)}</span><span>${active + archived} тикетов</span></div>
                    <p class="software-link">${link(item.link, item.link)}</p></div>
                    <div class="inline-actions">${manager ? `${button(`edit-${item.id}`, "Изменить")}${button(`delete-${item.id}`, "Удалить")}` : ""}
                        <a class="button button-secondary" href="${e(url("tickets.html", { software: item.id }))}">Открыть тикеты</a></div></article>`;
            }));
            list.innerHTML = cards.join("") || '<p class="empty-state">ПО пока не добавлено.</p>';
            if (!manager) return;
            items.forEach(item => {
                action($(`edit-${item.id}`), () => {
                    editing = item.id;
                    $("software-name").value = item.name;
                    $("software-version").value = item.version;
                    $("software-link").value = item.link;
                    $("software-dialog-title").textContent = "Изменить ПО";
                    dialog("software", true);
                });
                action($(`delete-${item.id}`), async () => {
                    if (!confirm(`Удалить ПО «${item.name}»?`)) return;
                    await request(`${projectPath}/software/${item.id}`, { method: "DELETE" });
                    await load();
                });
            });
        };
        action($("add-software"), () => {
            editing = null;
            $("software-form").reset();
            message("", $("software-form"));
            $("software-dialog-title").textContent = "Добавить ПО";
            dialog("software", true);
        });
        action($("software-form"), async () => {
            await request(`${projectPath}/software${editing ? `/${editing}` : ""}`, { method: editing ? "PUT" : "POST", body: { name: value("software-name"), version: value("software-version"), link: value("software-link") } });
            dialog("software").close();
            await load();
        }, "submit");
        await load();
    }
    async function members() {
        $("add-member").hidden = !manager;
        const load = async () => {
            const items = await request(`${projectPath}/members`);
            const table = document.querySelector(".members-table");
            table.querySelector("thead").innerHTML = '<tr><th scope="col">Участник</th><th scope="col">Роль в проекте</th><th scope="col">Действия</th></tr>';
            $("members-body").innerHTML = items.map(item => `<tr><td><div class="member-identity">${B.avatar(item.user_id)}
                <div><strong>${e(item.name)}</strong><span class="member-email">${e(item.email)}</span></div></div></td>
                <td><span class="status-badge">${e(roles[item.role])}</span></td><td>${manager ? `<div class="member-actions">${item.user_id === user.id ? '<span class="muted">Это вы</span>' : ""}
                    <select aria-label="Роль ${e(item.name)}" id="role-${item.user_id}">${Object.entries(roles).map(([key, title]) => `<option value="${key}" ${key === item.role ? "selected" : ""}>${title}</option>`).join("")}</select>
                    ${button(`remove-${item.user_id}`, "Удалить")}</div>` : item.user_id === user.id ? "Это вы" : "—"}</td></tr>`).join("");
            B.renderAvatars($("members-body"));
            if (!manager) return;
            items.forEach(item => {
                const control = $(`role-${item.user_id}`);
                control.addEventListener("change", async () => {
                    control.disabled = true;
                    try {
                        await request(`${projectPath}/members/${item.user_id}`, { method: "PATCH", body: { role: control.value } });
                        if (item.user_id === user.id) location.reload();
                        else await load();
                    } catch (error) { control.value = item.role; message(error.message); }
                    finally { control.disabled = false; }
                });
                action($(`remove-${item.user_id}`), async () => {
                    if (!confirm(`Удалить участника «${item.name}» из проекта?`)) return;
                    await request(`${projectPath}/members/${item.user_id}`, { method: "DELETE" });
                    if (item.user_id === user.id) location.href = "projects.html";
                    else await load();
                });
            });
        };
        action($("add-member"), () => { $("member-form").reset(); message("", $("member-form")); dialog("member", true); });
        action($("member-form"), async () => {
            await request(`${projectPath}/members`, { method: "POST", body: { email: value("member-user"), role: value("member-role") } });
            dialog("member").close();
            await load();
        }, "submit");
        await load();
    }
    function validateFiles(files) {
        for (const file of files) {
            if (!/\.(png|jpe?g|webp|pdf|txt|log|zip)$/i.test(file.name)) throw new Error(`«${file.name}»: разрешены PNG, JPG, JPEG, WEBP, PDF, TXT, LOG и ZIP.`);
            if (!file.size || file.size > 10 * 1024 * 1024) throw new Error(`«${file.name}»: размер должен быть от 1 байта до 10 МиБ.`);
            if (file.name.length > 255) throw new Error("Имя файла не должно превышать 255 символов.");
        }
    }
    async function uploadFiles(path, files) {
        for (const file of files) {
            const body = new FormData();
            body.append("file", file);
            try { await request(`${path}/attachments/upload`, { method: "POST", body }); }
            catch (error) { throw new Error(`Не удалось загрузить «${file.name}»: ${error.message}`); }
        }
    }
    const ticketBody = () => ({ name: value("ticket-name"), description: value("ticket-description"), reproduction_steps: value("ticket-steps"), expected_result: value("expected-result"), actual_result: value("actual-result"), software_id: value("ticket-software"), affected_version: value("ticket-version"), priority: value("ticket-priority") });
    function detailUrl(id) {
        const screen = project.role === "Developer" ? "developer" : project.role === "Tester" ? "tester" : "manager";
        return url(`ticket-${screen}.html`, { ticket: id });
    }
    async function createTicket() {
        if (!reporter) {
            $("ticket-form").hidden = true;
            throw new Error("Создавать и редактировать тикеты могут руководитель и тестировщик.");
        }
        const items = await request(`${projectPath}/software`);
        options($("ticket-software"), items, "Выберите ПО");
        if (!items.length) message(manager ? "Сначала добавьте ПО на странице «ПО проекта»." : "Для создания тикета попросите руководителя добавить ПО.", undefined, false);
        $("ticket-software").onchange = () => { $("ticket-version").value = items.find(item => item.id === value("ticket-software"))?.version || ""; };
        if (ticketId) {
            const item = await request(`${projectPath}/tickets/${ticketId}`);
            if (item.archived_at || !["New", "UnderRevision"].includes(item.status) || (!manager && item.creator_id !== user.id)) {
                $("ticket-form").hidden = true;
                throw new Error("Этот тикет уже нельзя редактировать.");
            }
            document.querySelector("h1").textContent = "Изменить тикет";
            $("ticket-form").querySelector('[type="submit"]').textContent = "Сохранить";
            const fields = { "ticket-name": "name", "ticket-description": "description", "ticket-steps": "reproduction_steps", "expected-result": "expected_result", "actual-result": "actual_result", "ticket-software": "software_id", "ticket-version": "affected_version", "ticket-priority": "priority" };
            Object.entries(fields).forEach(([id, key]) => $(id).value = item[key]);
        }
        $("ticket-files").accept = ".png,.jpg,.jpeg,.webp,.pdf,.txt,.log,.zip";
        $("ticket-files").onchange = () => {
            const files = [...$("ticket-files").files];
            $("attachment-list").innerHTML = files.map(file => `<li>${e(file.name)} · ${Math.ceil(file.size / 1024)} КБ</li>`).join("");
            try { validateFiles(files); $("file-error").hidden = true; }
            catch (error) { $("file-error").textContent = error.message; $("file-error").hidden = false; }
        };
        let savedId = null;
        let saved = false;
        action($("ticket-form"), async () => {
            const files = [...$("ticket-files").files];
            validateFiles(files);
            const item = await request(`${projectPath}/tickets${ticketId || savedId ? `/${ticketId || savedId}` : ""}`, { method: ticketId || savedId ? "PUT" : "POST", body: ticketBody() });
            savedId = item.id;
            saved = true;
            try { await uploadFiles(`${projectPath}/tickets/${item.id}`, files); }
            catch (error) {
                $("ticket-files").value = "";
                message(`Тикет сохранён. ${error.message} Откройте тикет, чтобы добавить недостающие вложения.`, $("ticket-form"));
                const open = document.createElement("a");
                open.className = "button button-secondary";
                open.href = detailUrl(item.id);
                open.textContent = "Открыть сохранённый тикет";
                $("ticket-form").querySelector(".request-message").append(" ", open);
                return;
            }
            location.href = detailUrl(item.id);
        }, "submit");
        window.addEventListener("beforeunload", event => {
            if ($( "ticket-form").dataset.busy && !saved) { event.preventDefault(); event.returnValue = ""; }
        });
    }
    async function tickets() {
        const create = document.querySelector('a[href^="create-ticket.html"]');
        create.hidden = !reporter;
        action(create, async () => {
            if (!reporter) return;
            const software = await request(`${projectPath}/software`);
            if (!software.length) {
                message(manager ? "Сначала добавьте ПО на странице «ПО проекта»." : "Для создания тикета попросите руководителя добавить ПО.", document.querySelector("main"), false);
                return;
            }
            location.href = create.href;
        });
        options($("priority-filter"), Object.entries(priorities).map(([id, name]) => ({ id, name })), "Все");
        options($("status-filter"), Object.entries(statuses).map(([id, name]) => ({ id, name })), "Все");
        options($("software-filter"), await request(`${projectPath}/software`), "Все ПО");
        const softwareId = new URLSearchParams(location.search).get("software");
        if (softwareId) $("software-filter").value = softwareId;
        let archived = false;
        let current = 1;
        let mode = "all";
        let generation = 0;
        const modeBar = document.createElement("div");
        modeBar.className = "inline-actions view-modes";
        modeBar.innerHTML = '<label for="ticket-mode">Показать</label><select id="ticket-mode"><option value="all">Все тикеты</option><option value="mine">Мои задачи</option><option value="plan">План исправлений</option></select>';
        $("ticket-filters").before(modeBar);
        const load = async (next = current) => {
            const ownGeneration = ++generation;
            current = next;
            const query = new URLSearchParams({ page: current, page_size: 6, archived, mine: mode === "mine", plan: mode === "plan" });
            for (const [key, id] of [["search", "ticket-search"], ["software_id", "software-filter"], ["priority", "priority-filter"], ["status", "status-filter"]]) {
                if (value(id)) query.set(key, value(id));
            }
            const data = await request(`${projectPath}/tickets?${query}`);
            if (ownGeneration !== generation) return;
            $("tickets-body").innerHTML = data.items.map(item => `<tr><td><a class="ticket-title" href="${e(detailUrl(item.id))}">${e(item.name)}</a><span class="ticket-code">${e(item.code)} · ${e(item.software_name)} · ${e(item.affected_version)}</span></td><td><span class="status-badge status-${e(item.status)}">${e(statuses[item.status])}</span></td><td>${e(priorities[item.priority])}</td><td>${e(item.assigned_to_name || "Не назначен")}</td><td>${e(shortDate(item.deadline))}</td></tr>`).join("");
            $("tickets-empty").hidden = data.items.length > 0;
            $("results-count").textContent = `Показано ${data.items.length} из ${data.total} ${archived ? "архивных" : "активных"} тикетов`;
            pager($("ticket-pagination"), current, Math.ceil(data.total / data.page_size), load, true);
            $("ticket-results").setAttribute("aria-labelledby", archived ? "archive-tab" : "active-tab");
            message("", document.querySelector("main"));
        };
        const stats = await Promise.all(["", "&status=InProgress", "&status=UnderReview", "&status=Closed"].map(filter => request(`${projectPath}/tickets?page_size=1${filter}`)));
        ["total-count", "progress-count", "review-count", "closed-count"].forEach((id, index) => $(id).textContent = stats[index].total);
        const archivedStats = await request(`${projectPath}/tickets?archived=true&page_size=1`);
        $("archive-count").textContent = `(${archivedStats.total})`;
        $("total-count").textContent = stats[0].total + archivedStats.total;
        $("closed-count").textContent = stats[3].total + archivedStats.total;
        for (const id of ["active-tab", "archive-tab"]) action($(id), async () => {
            archived = id === "archive-tab";
            for (const tab of ["active-tab", "archive-tab"]) {
                $(tab).classList.toggle("active", tab === id);
                $(tab).setAttribute("aria-selected", String(tab === id));
                $(tab).tabIndex = tab === id ? 0 : -1;
            }
            await load(1);
        });
        let timer;
        $("ticket-search").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => load(1).catch(error => message(error.message)), 300); });
        for (const id of ["software-filter", "priority-filter", "status-filter"]) $(id).onchange = () => load(1).catch(error => message(error.message));
        $("ticket-mode").onchange = () => { mode = value("ticket-mode"); load(1).catch(error => message(error.message)); };
        action($("ticket-filters"), () => load(1), "submit");
        $("ticket-filters").addEventListener("reset", () => setTimeout(() => load(1).catch(error => message(error.message)), 0));
        await load(1);
    }
    async function ticket() {
        if (!ticketId || !/^[\da-f]{8}-[\da-f-]{27}$/i.test(ticketId)) throw new Error("Откройте тикет из списка тикетов проекта.");
        const path = `${projectPath}/tickets/${ticketId}`;
        const [item, attachments, history, members, assignments] = await Promise.all([request(path), request(`${path}/attachments`), request(`${path}/history`), request(`${projectPath}/members`), request(`${path}/assignments`)]);
        const editable = !item.archived_at && item.status !== "Closed";
        const mine = project.role === "Developer" && item.assigned_to_id === user.id;
        const canEdit = editable && ["New", "UnderRevision"].includes(item.status) && (manager || (reporter && item.creator_id === user.id));
        const canTake = project.role === "Developer" && editable && !item.assigned_to_id && ["New", "UnderRevision"].includes(item.status);
        const canRefuse = mine && editable && item.status !== "UnderReview";
        const canPlan = manager && editable && item.status !== "UnderReview";
        const canReview = reporter && item.status === "UnderReview" && editable && item.assigned_to_id !== user.id;
        const main = document.querySelector("main");
        const tabs = `<nav class="project-tabs" aria-label="Вкладки проекта"><a class="project-tab active" href="${e(url("tickets.html"))}" aria-current="page">Тикеты</a><a class="project-tab" href="${e(url("software.html"))}">ПО</a><a class="project-tab" href="${e(url("members.html"))}">Участники</a></nav>`;
        const state = `<p class="ticket-meta">Статус: ${e(statuses[item.status])} · Приоритет: ${e(priorities[item.priority])}</p>`;
        const details = `<h3>Ответственный</h3><p>${e(item.assigned_to_name || "Не назначен")}</p><h3>Дедлайн</h3><p>${e(shortDate(item.deadline))}</p><h3>Основание планирования</h3><p class="preserve-lines">${e(item.planning_reason || "Не указано")}</p>`;
        const planning = canPlan ? `<form id="assignment-form"><div class="form-field"><label for="ticket-assignee">Ответственный *</label><select id="ticket-assignee" required></select></div>${field("ticket-deadline", "Дедлайн", "datetime-local", true)}${field("planning-reason", "Основание планирования", "textarea", true, item.planning_reason, 2000)}<p class="form-note">Укажите, кто исправляет баг, к какому сроку и почему выбраны эти сроки.</p><button class="button button-primary" type="submit">Сохранить назначение</button></form>` : details;
        const result = item.fix_description ? `<h3>Результат исправления</h3><p class="preserve-lines">${e(item.fix_description)}</p><p class="fix-reference">${link(item.commit_url, item.commit_url)}</p><p>Сборка: ${e(item.test_build || "Не указана")} · Релиз: ${e(item.fix_release || "Не указан")}</p>` : "";
        const review = canReview ? `<form id="review-form">${field("return-reason", "Причина возврата (для доработки)", "textarea", false, "", 5000)}${field("review-release", "Релиз исправления", "text", false, item.fix_release, 100)}<div class="review-actions"><button class="button button-secondary" type="submit" value="return" name="action">На доработку</button><button class="button button-primary" type="submit" value="close" name="action">Закрыть тикет</button></div></form>` : "";
        const sendFix = mine && editable && ["InProgress", "UnderRevision"].includes(item.status);
        const fixDialog = sendFix ? `<dialog class="modal" id="fix-dialog" aria-labelledby="fix-dialog-title"><div class="modal-heading"><h2 id="fix-dialog-title">Передать на проверку</h2><button class="modal-close" type="button" data-close-fix aria-label="Закрыть">×</button></div><p class="review-ticket">${e(item.code)} · ${e(item.name)}</p><form id="fix-form">${field("fix-description", "Что исправлено", "textarea", true, item.fix_description, 5000)}${field("commit-url", "Ссылка на коммит или MR", "url", true, item.commit_url)}${field("test-build", "Сборка для проверки", "text", true, item.test_build)}${field("fix-release", "Релиз исправления", "text", false, item.fix_release, 100)}<div class="review-notice"><p>Тикет перейдёт в статус «На проверке».</p><p>Результат проверит тестировщик проекта.</p></div><div class="modal-actions"><button class="button button-secondary" type="button" data-close-fix>Отмена</button><button class="button button-primary" type="submit">Передать на проверку</button></div></form></dialog>` : "";
        const work = `<section class="content-panel ticket-work"><h2>Работа над тикетом</h2>${item.return_reason ? `<h3>Причина возврата</h3><p class="preserve-lines">${e(item.return_reason)}</p>` : ""}${result}${mine && editable ? '<p class="work-description">Вы исправляете этот баг</p><p class="work-hint">После исправления укажите коммит или MR и сборку, в которой можно проверить результат.</p>' : ""}${mine && editable && ["New", "UnderRevision"].includes(item.status) ? button("start-ticket", "Начать работу", true) : ""}${sendFix ? button("open-fix", "Передать на проверку", true) : ""}${canTake ? button("take-ticket", "Взять в разработку", true) : ""}${canRefuse ? button("refuse-ticket", "Отказаться от разработки") : ""}${!mine ? '<p class="muted">Действия зависят от назначения и статуса тикета.</p>' : ""}</section>`;
        let side;
        if (manager) {
            side = `<section class="content-panel ticket-management"><h2>Управление тикетом</h2>${state}${planning}${item.archived_at ? '<p class="badge">В архиве</p>' : ""}${canReview ? result + review : ""}</section>`;
        } else if (project.role === "Tester") {
            side = `<section class="content-panel ticket-review"><h2>Проверка исправления</h2>${state}<p class="review-details">Ответственный: ${e(item.assigned_to_name || "Не назначен")}</p><p class="review-details">Дедлайн: ${e(shortDate(item.deadline))}</p>${result}${review}${!canReview ? '<p class="muted">Проверка станет доступна после передачи исправления.</p>' : ""}</section>`;
        } else {
            side = `<section class="content-panel ticket-planning"><h2>Планирование</h2><div class="ticket-badges"><span class="status-badge status-${e(item.status)}">${e(statuses[item.status])}</span><span class="status-badge">${e(priorities[item.priority])}</span>${item.archived_at ? '<span class="badge">В архиве</span>' : ""}</div>${details}</section>${work}`;
        }
        main.innerHTML = `<div class="page-heading"><div><h1>${e(item.name)}</h1><p class="muted">${e(item.code)} · Создан ${e(shortDate(item.created_at))} (${e(item.creator_name)}) · ${e(item.software_name)} · ${e(item.affected_version)}</p></div><a class="button button-secondary" href="${e(url("tickets.html"))}">К списку тикетов</a></div>${tabs}
            ${canEdit || (reporter && item.status === "Closed") || item.archived_at ? `<div class="inline-actions ticket-extra-actions">${canEdit ? `<a class="button button-secondary" href="${e(url("create-ticket.html", { ticket: item.id }))}">Изменить тикет</a>` : ""}${reporter && item.status === "Closed" && !item.archived_at ? button("archive-ticket", "Отправить в архив") : ""}${manager && item.archived_at ? button("restore-ticket", "Восстановить из архива") + button("delete-archived-ticket", "Удалить из архива") : ""}</div>` : ""}
            <div class="ticket-card-grid"><section class="content-panel ticket-section"><h2>Описание и вложения</h2><h3>Описание</h3><p class="preserve-lines">${e(item.description)}</p><h3>Шаги воспроизведения</h3><p class="preserve-lines">${e(item.reproduction_steps)}</p><div class="result-fields"><div><h3>Ожидаемый результат</h3><p class="preserve-lines">${e(item.expected_result)}</p></div><div><h3>Фактический результат</h3><p class="preserve-lines">${e(item.actual_result)}</p></div></div><h3>Вложения · ${attachments.length}</h3><div id="detail-attachments"></div>${editable ? '<details class="attachment-upload"><summary>Добавить вложения</summary><form id="attachment-form"><div class="form-field"><label for="detail-files">Добавить файлы, до 10 МиБ каждый</label><input id="detail-files" type="file" multiple required accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.log,.zip"></div><button class="button button-secondary" type="submit">Загрузить</button></form></details>' : ""}</section><div class="ticket-side-panels">${side}</div></div>
            <section class="content-panel ticket-history"><h2>История тикета</h2><ul class="history-list"></ul></section>${fixDialog}`;
        const events = [
            { at: item.created_at, text: `${item.creator_name} создал тикет` },
            ...history.map(change => ({ at: change.changed_at, text: `${change.editor_name}: ${statuses[change.old_status]} → ${statuses[change.new_status]}` })),
            ...assignments.map(assignment => ({ at: assignment.assigned_at, text: `${assignment.assigned_by_name} назначил исполнителя: ${assignment.assigned_to_name}` }))
        ].sort((left, right) => new Date(left.at) - new Date(right.at));
        main.querySelector(".history-list").innerHTML = events.map(event => `<li><time>${e(date(event.at))}</time><span>${e(event.text)}</span></li>`).join("");
        document.title = `${item.code} — Bugtrack`;
        attachments.forEach(file => {
            const row = document.createElement("div");
            row.className = "ticket-attachment";
            row.innerHTML = `<strong>${e(file.file_name)}</strong><div class="inline-actions">${button(`download-${file.id}`, "Скачать")}${editable && (manager || item.creator_id === user.id) ? button(`remove-file-${file.id}`, "Удалить") : ""}</div>`;
            $("detail-attachments").append(row);
            action($(`download-${file.id}`), async () => {
                const blob = await request(`${path}/attachments/${file.id}/download`, { blob: true });
                const objectUrl = URL.createObjectURL(blob);
                const anchor = document.createElement("a");
                anchor.href = objectUrl;
                anchor.download = file.file_name;
                document.body.append(anchor);
                anchor.click();
                anchor.remove();
                setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
            });
            action($(`remove-file-${file.id}`), async () => {
                if (!confirm(`Удалить вложение «${file.file_name}»?`)) return;
                await request(`${path}/attachments/${file.id}`, { method: "DELETE" });
                await ticket();
            });
        });
        if (canPlan) {
            options($("ticket-assignee"), members.filter(member => member.role === "Developer").map(member => ({ id: member.user_id, name: member.name })), "Выберите разработчика");
            $("ticket-assignee").value = item.assigned_to_id || "";
            if (item.deadline) {
                const local = new Date(item.deadline);
                $("ticket-deadline").value = new Date(local.getTime() - local.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
            }
            action($("assignment-form"), async () => {
                const deadline = new Date(value("ticket-deadline"));
                if (deadline <= new Date()) throw new Error("Срок должен быть в будущем.");
                await request(`${path}/plan`, { method: "PATCH", body: { assigned_to_id: value("ticket-assignee"), deadline: deadline.toISOString(), planning_reason: value("planning-reason") } });
                await ticket();
            }, "submit");
        }
        action($("take-ticket"), async () => {
            await request(`${path}/take`, { method: "POST" });
            await ticket();
        });
        action($("refuse-ticket"), async () => {
            if (!confirm("Отказаться от разработки этого тикета?")) return;
            await request(`${path}/refuse`, { method: "POST" });
            await ticket();
        });
        action($("start-ticket"), async () => { await request(`${path}/status`, { method: "PATCH", body: { status: "InProgress" } }); await ticket(); });
        action($("open-fix"), () => dialog("fix", true));
        action($("fix-form"), async () => {
            await request(`${path}/status`, { method: "PATCH", body: { status: "UnderReview", fix_description: value("fix-description"), commit_url: value("commit-url") || null, test_build: value("test-build") || null, fix_release: value("fix-release") || null } });
            dialog("fix").close();
            await ticket();
        }, "submit");
        action($("review-form"), async event => {
            const returning = event.submitter?.value === "return";
            if (returning && !value("return-reason")) throw new Error("Укажите причину возврата на доработку.");
            await request(`${path}/status`, { method: "PATCH", body: { status: returning ? "UnderRevision" : "Closed", return_reason: returning ? value("return-reason") : null, fix_release: value("review-release") || null } });
            await ticket();
        }, "submit");
        for (const [id, endpoint] of [["archive-ticket", "archive"], ["restore-ticket", "restore"]]) action($(id), async () => { await request(`${path}/${endpoint}`, { method: "POST" }); await ticket(); });
        action($("delete-archived-ticket"), async () => {
            if (!confirm(`Удалить тикет «${item.name}» из архива навсегда вместе с вложениями и историей?`)) return;
            await request(`${path}/archive`, { method: "DELETE" });
            location.href = url("tickets.html");
        });
        action($("attachment-form"), async () => {
            const files = [...$("detail-files").files];
            validateFiles(files);
            let failure;
            try { await uploadFiles(path, files); }
            catch (error) { failure = error; }
            await ticket();
            if (failure) throw failure;
        }, "submit");
    }
    async function support() {
        const main = document.querySelector("main");
        const admin = user.system_role === "Admin";
        main.innerHTML = `<div class="page-heading"><div><h1>Поддержка</h1><p class="muted">${admin ? "Выберите чат пользователя." : "Ваши обращения и переписка с поддержкой."}</p></div>${!admin ? button("new-support-chat", "Новый чат", true) : ""}</div>
            <div class="support-layout"><section class="content-panel support-chat-list"><h2>Чаты</h2><div id="support-chat-list"></div><div id="support-chat-pages" class="inline-actions"></div></section>
            <section class="support-chat"><header class="support-chat-header"><div><h2 id="support-chat-title">Выберите чат</h2><p id="support-chat-subject"></p></div></header>
            <div class="support-messages" id="support-messages" aria-live="polite"><p class="support-empty">${admin ? "Откройте чат, чтобы написать сообщение." : "Откройте чат или создайте новое обращение."}</p></div>
            <div id="support-message-pages" class="inline-actions support-message-pages"></div>
            <form class="support-composer" id="support-compose"><label class="visually-hidden" for="support-text">Сообщение</label><textarea id="support-text" rows="2" maxlength="10000" placeholder="Напишите сообщение…" required disabled></textarea><button class="button button-primary" id="support-send" type="submit" disabled>Отправить</button></form></section></div>
            <dialog class="modal" id="support-chat-dialog" aria-labelledby="support-new-title"><div class="modal-heading"><h2 id="support-new-title">Новый чат поддержки</h2><button class="modal-close" type="button" data-close-support-chat aria-label="Закрыть">×</button></div><form id="support-new-form"><div class="form-field"><label for="support-first-message">Первое сообщение *</label><textarea id="support-first-message" rows="5" maxlength="10000" required></textarea></div><div class="modal-actions"><button class="button" type="button" data-close-support-chat>Отмена</button><button class="button button-primary" type="submit">Создать чат</button></div></form></dialog>`;
        const compose = $("support-compose");
        const text = $("support-text");
        const send = $("support-send");
        let selected = null;
        let ready = false;
        let chatsPage = 1;
        let messagesPage = 1;
        let generation = 0;
        let chatsGeneration = 0;
        let refreshing = false;
        const drafts = new Map();
        const updateSend = () => send.disabled = !ready || (admin && !selected) || !text.value.trim() || !!compose.dataset.busy;
        const markSelected = () => document.querySelectorAll("[data-support-chat]").forEach(control => {
            const active = control.dataset.supportChat === selected;
            control.classList.toggle("active", active);
            control.setAttribute("aria-pressed", String(active));
        });
        const loadChats = async (pageNumber = chatsPage) => {
            const ownGeneration = ++chatsGeneration;
            const data = await request(`/api/support/chats?page=${pageNumber}&per_page=20`);
            if (ownGeneration !== chatsGeneration) return data;
            chatsPage = pageNumber;
            $("support-chat-list").innerHTML = data.chats.length ? data.chats.map(chat => `<button class="support-chat-link${chat.unread_count > 0 ? " support-chat-unread" : ""}" type="button" data-support-chat="${e(chat.id)}" aria-pressed="false">${B.avatar(chat.author_id)}<strong>${e(chat.subject)}</strong>${chat.unread_count > 0 ? `<span class="unread-badge">Непрочитанных: ${chat.unread_count}</span>` : ""}${admin ? `<span>${e(chat.author_name)}</span><small>${e(chat.author_email)}</small>` : ""}<small>${e(date(chat.last_message_at))} · ${chat.message_count} сообщений</small></button>`).join("") : `<p class="muted">${admin ? "Обращений пока нет." : "Новый чат"}</p>`;
            document.querySelectorAll("[data-support-chat]").forEach(control => action(control, () => openChat(control.dataset.supportChat)));
            if (!admin && !data.chats.length) {
                $("support-chat-list").innerHTML = '<button class="support-chat-link active" type="button" id="support-draft-chat">Новый чат</button>';
                action($("support-draft-chat"), openDraft);
            }
            main.querySelector(".support-chat").hidden = admin && !data.chats.length;
            let empty = $("support-no-requests");
            if (!empty) {
                empty = document.createElement("p"); empty.id = "support-no-requests"; empty.className = "content-panel support-empty";
                empty.textContent = "Обращений пока нет";
                main.querySelector(".support-layout").append(empty);
            }
            empty.hidden = !admin || data.chats.length > 0;
            B.renderAvatars($("support-chat-list"));
            markSelected();
            pager($("support-chat-pages"), chatsPage, data.pagination.totalPages, loadChats);
            return data;
        };
        const loadMessages = async (pageNumber = messagesPage, scroll = true) => {
            const chatId = selected;
            if (!chatId) return;
            const ownGeneration = ++generation;
            const data = await request(`/api/support/chats/${encodeURIComponent(chatId)}/messages?page=${pageNumber}&per_page=50`);
            if (selected !== chatId || ownGeneration !== generation) return;
            messagesPage = pageNumber;
            $("support-chat-title").textContent = admin ? `Чат с ${data.chat.author_name}` : "Поддержка";
            $("support-chat-subject").textContent = data.chat.subject;
            const list = $("support-messages");
            const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
            list.innerHTML = data.messages.slice().reverse().map(item => `<article class="support-message${item.author_id === user.id ? " support-message-own" : ""}"><div class="support-author">${B.avatar(item.author_id)}<strong>${e(item.author_name)}</strong></div><p class="preserve-lines">${e(item.text)}</p><small>${e(date(item.created_at))}</small></article>`).join("");
            pager($("support-message-pages"), messagesPage, data.pagination.totalPages, next => loadMessages(next));
            B.renderAvatars(list);
            if (!document.hidden && pageNumber === 1 && data.chat.unread_count > 0) {
                const latest = data.messages.reduce((max, item) => !max || new Date(item.created_at) > new Date(max) ? item.created_at : max, null);
                if (latest) {
                    await request(`/api/support/chats/${encodeURIComponent(chatId)}/read?${new URLSearchParams({ through: latest })}`, { method: "PATCH" });
                    if (selected !== chatId || ownGeneration !== generation) return;
                    window.dispatchEvent(new Event("bugtrack-notifications-changed"));
                    await loadChats();
                }
            }
            if (selected !== chatId || ownGeneration !== generation) return;
            ready = true;
            text.disabled = false;
            updateSend();
            if (scroll || atBottom) list.scrollTop = list.scrollHeight;
        };
        function openDraft() {
            if (compose.dataset.busy) return;
            if (selected) drafts.set(selected, text.value);
            selected = null;
            generation++;
            ready = true;
            text.disabled = false;
            text.value = drafts.get("new") || "";
            $("support-chat-title").textContent = "Поддержка";
            $("support-chat-subject").textContent = "Новый чат";
            $("support-messages").innerHTML = '<p class="support-empty">Напишите первое сообщение в поддержку.</p>';
            $("support-message-pages").replaceChildren();
            const address = new URL(location.href); address.searchParams.delete("chat"); history.replaceState(null, "", address);
            markSelected(); updateSend();
        }
        async function openChat(id) {
            if (compose.dataset.busy) return;
            drafts.set(selected || "new", text.value);
            selected = id;
            ready = false;
            text.value = drafts.get(id) || "";
            text.disabled = true;
            updateSend();
            $("support-chat-title").textContent = "Загрузка чата…";
            $("support-chat-subject").textContent = "";
            $("support-messages").replaceChildren();
            $("support-message-pages").replaceChildren();
            markSelected();
            await loadMessages(1);
            if (selected !== id || !ready) return;
            const target = new URL(location.href);
            target.searchParams.set("chat", id);
            history.replaceState(null, "", target);
        }
        text.oninput = updateSend;
        action(compose, async () => {
            if (!ready || (admin && !selected) || !text.value.trim()) return;
            let chatId = selected;
            if (!chatId) {
                const created = await request("/api/support/chats", { method: "POST", body: { text: text.value.trim() } });
                chatId = selected = created.id;
                drafts.delete("new");
                const address = new URL(location.href);
                address.searchParams.set("chat", chatId);
                history.replaceState(null, "", address);
            } else await request(`/api/support/chats/${encodeURIComponent(chatId)}/messages`, { method: "POST", body: { text: text.value.trim() } });
            drafts.delete(chatId);
            text.value = "";
            await loadMessages(1);
            await loadChats(1);
            setTimeout(updateSend, 0);
        }, "submit");
        action($("new-support-chat"), () => {
            $("support-new-form").reset();
            dialog("support-chat", true);
        });
        action($("support-new-form"), async () => {
            const created = await request("/api/support/chats", { method: "POST", body: { text: value("support-first-message") } });
            dialog("support-chat").close();
            try {
                await loadChats(1);
                await openChat(created.id);
            } catch (error) {
                message("Чат создан. Обновите страницу, чтобы открыть его.", main);
            }
        }, "submit");
        const initial = await loadChats(1);
        const requested = new URLSearchParams(location.search).get("chat");
        if (!selected && (requested || initial.chats.length)) await openChat(requested || initial.chats[0].id);
        else if (!admin && !initial.chats.length) openDraft();
        window.addEventListener("bugtrack-notifications-changed", () => { loadChats().catch(() => {}); });
        document.addEventListener("visibilitychange", () => {
            if (!document.hidden && selected && !compose.dataset.busy) loadMessages(1, false).catch(() => {});
        });
        setInterval(async () => {
            if (document.hidden || refreshing || compose.dataset.busy) return;
            refreshing = true;
            try {
                await loadChats();
                if (selected && messagesPage === 1) await loadMessages(1, false);
            } catch {
            } finally { refreshing = false; }
        }, 5000);
    }

    async function profile() {
        const main = document.querySelector("main");
        let currentUser = user;
        main.innerHTML = `<div class="page-heading"><h1>Мой профиль</h1></div><section class="content-panel profile-panel">
            <div class="profile-heading"><div class="profile-avatar" aria-label="Аватар"></div><h2 class="profile-title">${e(user.name)}</h2></div>
            <form id="avatar-form"><div class="form-field"><label for="profile-avatar-file">Аватар</label><input id="profile-avatar-file" type="file" accept="image/png,image/jpeg,image/webp" required><p class="form-note">PNG, JPG или WEBP, до 2 МБ.</p></div><div class="inline-actions"><button class="button" type="submit">Сохранить аватар</button><button class="text-button" type="button" id="remove-avatar" ${user.has_avatar ? "" : "hidden"}>Удалить аватар</button></div></form>
            <form id="profile-form"><div class="form-field"><label for="profile-last-name">Фамилия *</label><input id="profile-last-name" autocomplete="family-name" maxlength="100" value="${e(user.last_name)}" required></div>
            <div class="form-field"><label for="profile-first-name">Имя *</label><input id="profile-first-name" autocomplete="given-name" maxlength="100" value="${e(user.first_name)}" required></div>
            <div class="form-field"><label for="profile-patronymic">Отчество</label><input id="profile-patronymic" autocomplete="additional-name" maxlength="100" value="${e(user.patronymic)}"></div>
            <div class="form-field"><label for="profile-email">Почта</label><input id="profile-email" type="email" value="${e(user.email)}" readonly><p class="form-note">Почту изменить нельзя.</p></div>
            <button class="button button-primary" type="submit">Сохранить ФИО</button></form>
            <div class="profile-password"><p>Пароль: ••••••••</p><details id="password-settings"><summary>Изменить пароль</summary><form id="password-form">
            <div class="form-field"><label for="current-password">Текущий пароль</label><input id="current-password" type="password" autocomplete="current-password" required></div>
            <div class="form-field"><label for="new-password">Новый пароль</label><input id="new-password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div>
            <div class="form-field"><label for="confirm-password">Повторите новый пароль</label><input id="confirm-password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div>
            <p class="form-note">От 8 до 128 символов, минимум одна буква и одна цифра.</p><button class="button button-primary" type="submit">Сменить пароль</button></form></details></div>
            </section>`;
        await B.renderUser(currentUser);
        action($("profile-form"), async () => {
            currentUser = await request("/api/me", { method: "PUT", body: {
                last_name: value("profile-last-name"), first_name: value("profile-first-name"),
                patronymic: value("profile-patronymic") || null
            } });
            await B.renderUser(currentUser);
            message("ФИО сохранено.", $("profile-form"), false);
        }, "submit");
        action($("avatar-form"), async () => {
            const file = $("profile-avatar-file").files[0];
            if (!file || file.size === 0 || file.size > 2 * 1024 * 1024) throw new Error("Выберите изображение размером до 2 МБ.");
            const body = new FormData();
            body.append("file", file);
            await request("/api/me/avatar", { method: "PUT", body });
            currentUser = await request("/api/me");
            await B.renderUser(currentUser, true);
            $("profile-avatar-file").value = "";
            $("remove-avatar").hidden = false;
            message("Аватар сохранён.", $("avatar-form"), false);
        }, "submit");
        action($("remove-avatar"), async () => {
            await request("/api/me/avatar", { method: "DELETE" });
            currentUser = await request("/api/me");
            await B.renderUser(currentUser, true);
            $("remove-avatar").hidden = true;
            message("Аватар удалён.", $("avatar-form"), false);
        });
        action($("password-form"), async () => {
            const current = $("current-password").value;
            const next = $("new-password").value;
            const confirmation = $("confirm-password").value;
            if (next !== confirmation) throw new Error("Новые пароли не совпадают.");
            if (next.length < 8 || next.length > 128 || !/\p{L}/u.test(next) || !/\d/.test(next))
                throw new Error("Новый пароль должен содержать от 8 до 128 символов, букву и цифру.");
            await request("/api/me/password", { method: "POST", body: {
                current_password: current, new_password: next, confirm_password: confirmation
            } });
            $("password-form").reset();
            $("password-settings").open = false;
            message("Пароль изменён.", main, false);
        }, "submit");
    }

    async function users() {
        if (user.system_role !== "Admin") throw new Error("Раздел доступен только администратору.");
        const main = document.querySelector("main");
        main.innerHTML = '<div class="page-heading"><h1>Пользователи</h1></div><section class="content-panel"><form id="user-filters" class="inline-actions"><label for="user-search">Имя или почта</label><input id="user-search" type="search" maxlength="200"><label for="user-sort">Сортировка</label><select id="user-sort"><option value="name_asc">Имя: А–Я</option><option value="name_desc">Имя: Я–А</option></select><button class="button" type="submit">Найти</button></form><div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">Имя</th><th scope="col">Почта</th><th scope="col">Роль</th><th scope="col">Статус</th><th scope="col">Действия</th></tr></thead><tbody id="users-body"></tbody></table></div><p id="users-total"></p><div id="users-pagination" class="inline-actions"></div></section>';
        let current = 1;
        const load = async (next = current) => {
            current = next;
            const query = new URLSearchParams({ sort: value("user-sort"), search: value("user-search"), page: current, page_size: 20 });
            const data = await request(`/api/users?${query}`);
            $("users-total").textContent = `Найдено: ${data.total}`;
            $("users-body").innerHTML = data.items.map(item => `<tr><td>${e(item.name)}${item.id === user.id ? " (вы)" : ""}</td><td>${e(item.email)}</td><td>${item.system_role === "Admin" ? "Администратор" : "Пользователь"}</td><td>${item.is_banned ? "Заблокирован" : "Активен"}</td><td><div class="inline-actions">${item.id !== user.id ? `<button class="text-button" type="button" data-user="${e(item.id)}" data-operation="${item.is_banned ? "unban" : "ban"}">${item.is_banned ? "Разблокировать" : "Заблокировать"}</button>` : ""}${item.system_role !== "Admin" ? `<button class="text-button" type="button" data-user="${e(item.id)}" data-operation="admin">Выдать права администратора</button>` : ""}</div></td></tr>`).join("");
            document.querySelectorAll("[data-operation]").forEach(control => action(control, async () => {
                if (!confirm("Выполнить действие: «" + control.textContent + "»?")) return;
                await request(`/api/users/${control.dataset.user}/${control.dataset.operation}`, { method: "POST" });
                await load();
            }));
            pager($("users-pagination"), current, Math.ceil(data.total / data.page_size), load);
        };
        action($("user-filters"), () => load(1), "submit");
        $("user-sort").onchange = () => load(1).catch(error => message(error.message));
        await load();
    }

    try {
        if (page === "projects") await projects();
        else if (page === "support") await support();
        else if (page === "users") await users();
        else if (page === "profile") await profile();
        else {
            if (!project) throw new Error("Выберите проект на странице «Мои проекты».");
            if (page === "software") await software();
            else if (page === "members") await members();
            else if (page === "tickets") await tickets();
            else if (page === "create-ticket") await createTicket();
            else if (page.startsWith("ticket-")) await ticket();
        }
    } catch (error) { message(error.message, document.querySelector("main")); }
})();
