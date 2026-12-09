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
    function pager(target, current, totalPages, load) {
        target.replaceChildren();
        if (totalPages < 2) return;
        for (const [label, next, disabled] of [["← Назад", current - 1, current <= 1], ["Далее →", current + 1, current >= totalPages]]) {
            const control = document.createElement("button");
            control.type = "button";
            control.className = "button button-secondary";
            control.textContent = label;
            control.disabled = disabled;
            action(control, () => load(next));
            target.append(control);
        }
        const text = document.createElement("span");
        text.textContent = `${current} / ${totalPages}`;
        target.append(text);
    }
    async function projects() {
        const grid = document.querySelector(".projects-grid");
        const load = async () => {
            const items = await request("/api/projects");
            grid.innerHTML = items.length ? items.map(item => `<article class="project-card"><div class="project-card-heading"><span class="project-icon icon-purple">${e(item.name.slice(0, 2).toUpperCase())}</span><span class="badge">${e(roles[item.role])}</span></div><h2>${e(item.name)}</h2><p class="project-description">${e(item.description || "Без описания")}</p><p>${link(item.link, "Репозиторий или продукт ↗")}</p><div class="project-card-footer"><span class="muted">${e(date(item.created_at))}</span><a class="button button-secondary" href="${e(url("tickets.html", { project: item.id }))}">Открыть проект →</a></div>${item.role === "Manager" ? `<button class="text-button" type="button" data-edit-project="${e(item.id)}">Изменить проект</button>` : ""}</article>`).join("") : '<p class="empty-state">Проектов пока нет. Создайте первый проект.</p>';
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
    }
    async function software() {
        const list = $("software-list");
        let items = [];
        let editing = null;
        $("add-software").hidden = !manager;
        const load = async () => {
            items = await request(`${projectPath}/software`);
            list.innerHTML = items.length ? items.map(item => `<article class="software-card"><div><h2>${e(item.name)}</h2><span class="version-badge">Версия ${e(item.version)}</span><p>${link(item.link, "Открыть ссылку ↗")}</p></div>${manager ? `<div class="inline-actions">${button(`edit-${item.id}`, "Изменить")}${button(`delete-${item.id}`, "Удалить")}</div>` : ""}</article>`).join("") : '<p class="empty-state">ПО пока не добавлено.</p>';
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
            table.querySelector("thead").innerHTML = "<tr><th>Участник</th><th>Почта</th><th>Роль</th><th>Действия</th></tr>";
            $("members-body").innerHTML = items.map(item => `<tr><td>${e(item.name)}${item.user_id === user.id ? " (вы)" : ""}</td><td>${e(item.email)}</td><td>${manager ? `<select aria-label="Роль ${e(item.name)}" id="role-${item.user_id}">${Object.entries(roles).map(([key, title]) => `<option value="${key}" ${key === item.role ? "selected" : ""}>${title}</option>`).join("")}</select>` : e(roles[item.role])}</td><td>${manager ? button(`remove-${item.user_id}`, "Удалить") : "—"}</td></tr>`).join("");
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
            if (item.archived_at || item.status !== "New" || (!manager && item.creator_id !== user.id)) {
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
        document.querySelector('a[href^="create-ticket.html"]').hidden = !reporter;
        options($("priority-filter"), Object.entries(priorities).map(([id, name]) => ({ id, name })), "Все");
        options($("status-filter"), Object.entries(statuses).map(([id, name]) => ({ id, name })), "Все");
        options($("software-filter"), await request(`${projectPath}/software`), "Все ПО");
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
            const query = new URLSearchParams({ page: current, page_size: 20, archived, mine: mode === "mine", plan: mode === "plan" });
            for (const [key, id] of [["search", "ticket-search"], ["software_id", "software-filter"], ["priority", "priority-filter"], ["status", "status-filter"]]) {
                if (value(id)) query.set(key, value(id));
            }
            const data = await request(`${projectPath}/tickets?${query}`);
            if (ownGeneration !== generation) return;
            $("tickets-body").innerHTML = data.items.map(item => `<tr><td><a class="ticket-title" href="${e(detailUrl(item.id))}">${e(item.name)}</a><span class="ticket-code">${e(item.code)} · ${e(item.software_name)} · ${e(item.affected_version)}</span></td><td><span class="status-badge">${e(statuses[item.status])}</span></td><td>${e(priorities[item.priority])}</td><td>${e(item.assigned_to_name || "Не назначен")}</td><td>${e(date(item.deadline))}</td></tr>`).join("");
            $("tickets-empty").hidden = data.items.length > 0;
            $("results-count").textContent = `Найдено: ${data.total}`;
            pager($("ticket-pagination"), current, Math.ceil(data.total / data.page_size), load);
            $("ticket-results").setAttribute("aria-labelledby", archived ? "archive-tab" : "active-tab");
            message("", document.querySelector("main"));
        };
        const stats = await Promise.all(["", "&status=InProgress", "&status=UnderReview", "&status=Closed"].map(filter => request(`${projectPath}/tickets?page_size=1${filter}`)));
        ["total-count", "progress-count", "review-count", "closed-count"].forEach((id, index) => $(id).textContent = stats[index].total);
        const archivedStats = await request(`${projectPath}/tickets?archived=true&page_size=1`);
        $("archive-count").textContent = `(${archivedStats.total})`;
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
        const canEdit = editable && item.status === "New" && (manager || (reporter && item.creator_id === user.id));
        const canPlan = manager && editable && item.status !== "UnderReview";
        const canReview = reporter && item.status === "UnderReview" && editable && item.assigned_to_id !== user.id;
        const main = document.querySelector("main");
        main.innerHTML = `<div class="page-heading"><div><h1>${e(item.name)}</h1><p class="muted">${e(item.code)} · ${e(item.creator_name)} · ${e(date(item.created_at))} · ${e(item.software_name)} · ${e(item.affected_version)}</p></div><a class="button button-secondary" href="${e(url("tickets.html"))}">К списку тикетов</a></div><div class="inline-actions">${canEdit ? `<a class="button button-secondary" href="${e(url("create-ticket.html", { ticket: item.id }))}">Изменить тикет</a>` : ""}${manager && item.status === "Closed" && !item.archived_at ? button("archive-ticket", "В архив") : ""}${manager && item.archived_at ? button("restore-ticket", "Восстановить из архива") : ""}</div><div class="ticket-card-grid"><section class="content-panel ticket-section"><h2>Описание и вложения</h2>${[["Описание", item.description], ["Шаги воспроизведения", item.reproduction_steps], ["Ожидаемый результат", item.expected_result], ["Фактический результат", item.actual_result]].map(([title, text]) => `<h3>${title}</h3><p class="preserve-lines">${e(text)}</p>`).join("")}<h3>Вложения · ${attachments.length}</h3><div id="detail-attachments"></div>${editable ? `<form id="attachment-form"><div class="form-field"><label for="detail-files">Добавить файлы, до 10 МиБ каждый</label><input id="detail-files" type="file" multiple required accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.log,.zip"></div><button class="button button-secondary" type="submit">Загрузить</button></form>` : ""}</section><div class="ticket-side-panels"><section class="content-panel ticket-planning"><h2>Планирование</h2><div class="ticket-badges"><span class="status-badge">${e(statuses[item.status])}</span><span class="status-badge">${e(priorities[item.priority])}</span>${item.archived_at ? '<span class="badge">В архиве</span>' : ""}</div><h3>Ответственный</h3><p>${e(item.assigned_to_name || "Не назначен")}</p><h3>Дедлайн</h3><p>${e(date(item.deadline))}</p><h3>Основание планирования</h3><p class="preserve-lines">${e(item.planning_reason || "Не указано")}</p>${canPlan ? `<form id="assignment-form"><div class="form-field"><label for="ticket-assignee">Разработчик *</label><select id="ticket-assignee" required></select></div>${field("ticket-deadline", "Дедлайн", "datetime-local", true)}${field("planning-reason", "Основание планирования", "textarea", true, item.planning_reason, 2000)}<button class="button button-primary" type="submit">Сохранить назначение</button></form>` : ""}</section><section class="content-panel ticket-work"><h2>Работа над тикетом</h2>${item.return_reason ? `<h3>Причина возврата</h3><p class="preserve-lines">${e(item.return_reason)}</p>` : ""}${item.fix_description ? `<h3>Что исправлено</h3><p class="preserve-lines">${e(item.fix_description)}</p><p>${link(item.commit_url, "Коммит или MR ↗")}</p><p>Сборка: ${e(item.test_build || "Не указана")}</p><p>Релиз: ${e(item.fix_release || "Не указан")}</p>` : ""}${mine && editable && ["New", "UnderRevision"].includes(item.status) ? button("start-ticket", "Начать работу", true) : ""}${mine && editable && ["InProgress", "UnderRevision"].includes(item.status) ? `<form id="fix-form">${field("fix-description", "Что исправлено", "textarea", true, item.fix_description, 5000)}${field("commit-url", "Ссылка на коммит или MR", "url", false, item.commit_url)}${field("test-build", "Сборка для проверки", "text", false, item.test_build)}${field("fix-release", "Релиз исправления", "text", false, item.fix_release, 100)}<button class="button button-primary" type="submit">Передать на проверку</button></form>` : ""}${canReview ? `<form id="review-form">${field("return-reason", "Причина возврата", "textarea", false, "", 5000)}${field("review-release", "Релиз исправления", "text", false, item.fix_release, 100)}<div class="inline-actions"><button class="button button-secondary" type="submit" value="return" name="action">На доработку</button><button class="button button-primary" type="submit" value="close" name="action">Закрыть тикет</button></div></form>` : ""}${!mine && !canReview ? '<p class="muted">Доступные действия зависят от вашей роли, назначения и статуса тикета.</p>' : ""}</section></div></div><section class="content-panel ticket-history"><h2>История тикета</h2><ul class="history-list"><li><time>${e(date(item.created_at))}</time><span>${e(item.creator_name)} создал тикет</span></li>${history.map(change => `<li><time>${e(date(change.changed_at))}</time><span>${e(change.editor_name)}: ${e(statuses[change.old_status])} → ${e(statuses[change.new_status])}</span></li>`).join("")}</ul></section>`;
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
        action($("start-ticket"), async () => { await request(`${path}/status`, { method: "PATCH", body: { status: "InProgress" } }); await ticket(); });
        action($("fix-form"), async () => {
            await request(`${path}/status`, { method: "PATCH", body: { status: "UnderReview", fix_description: value("fix-description"), commit_url: value("commit-url") || null, test_build: value("test-build") || null, fix_release: value("fix-release") || null } });
            await ticket();
        }, "submit");
        action($("review-form"), async event => {
            const returning = event.submitter?.value === "return";
            if (returning && !value("return-reason")) throw new Error("Укажите причину возврата на доработку.");
            await request(`${path}/status`, { method: "PATCH", body: { status: returning ? "UnderRevision" : "Closed", return_reason: returning ? value("return-reason") : null, fix_release: value("review-release") || null } });
            await ticket();
        }, "submit");
        for (const [id, endpoint] of [["archive-ticket", "archive"], ["restore-ticket", "restore"]]) action($(id), async () => { await request(`${path}/${endpoint}`, { method: "POST" }); await ticket(); });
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
        const text = $("support-text");
        const send = $("support-send");
        const hint = document.querySelector(".page-heading .muted");
        hint.textContent = user.system_role === "Admin" ? "Обращения пользователей в поддержку." : "Отправьте обращение администратору. Здесь отображаются ваши отправленные обращения.";
        document.querySelector(".support-chat-header h2").textContent = "Обращения в поддержку";
        text.maxLength = 10000;
        const pagination = document.createElement("div");
        pagination.className = "inline-actions";
        $("support-messages").after(pagination);
        let current = 1;
        const load = async (pageNumber = current) => {
            current = pageNumber;
            const data = await request(`/api/support?page=${current}&per_page=20`);
            $("support-messages").innerHTML = data.messages.length ? data.messages.slice().reverse().map(item => `<article class="support-message"><strong>${e(item.author_name)}</strong><p class="preserve-lines">${e(item.text)}</p><small>${e(date(item.created_at))}</small></article>`).join("") : '<p class="support-empty">Обращений пока нет.</p>';
            pager(pagination, current, data.pagination.totalPages, load);
        };
        text.oninput = () => send.disabled = !text.value.trim();
        action(send, async () => {
            if (!text.value.trim()) return;
            await request("/api/support", { method: "POST", body: { text: text.value.trim() } });
            text.value = "";
            await load(1);
            message("Обращение отправлено.", undefined, false);
            setTimeout(() => { send.disabled = !text.value.trim(); }, 0);
        });
        await load(1);
    }
    try {
        if (page === "projects") await projects();
        else if (page === "support") await support();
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
