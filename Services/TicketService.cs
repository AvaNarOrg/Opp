using Bugtrack.Api.Classes;
using Bugtrack.Api.Data;
using Bugtrack.Api.Enums;
using Microsoft.EntityFrameworkCore;
using System.Diagnostics.CodeAnalysis;
using System.Linq.Expressions;

public class TicketService : ITicketService
{
    private readonly AppDbContext db;
    private readonly AttachmentStorage attachmentStorage;

    public TicketService(
        AppDbContext db,
        AttachmentStorage attachmentStorage)
    {
        this.db = db;
        this.attachmentStorage = attachmentStorage;
    }
    public async Task<TicketResponse> CreateAsync(
        Guid userId,
        Guid projectId,
        CreateTicketRequest data)
    {
        await using var transaction =
            await db.Database.BeginTransactionAsync();

        await LockProjectAsync(projectId);

        var member = await RequireMemberAsync(userId, projectId);

        RequireReporter(member);

        await ValidateSoftwareAsync(projectId, data.SoftwareId);

        ValidatePriority(data.Priority);

        var number = await db.Tickets.CountAsync(
            item => item.ProjectId == projectId) + 1;

        var code = $"BUG-{number}";

        while (await db.Tickets.AnyAsync(item =>
            item.ProjectId == projectId &&
            item.Code == code))
        {
            number++;
            code = $"BUG-{number}";
        }

        var ticket = Ticket.Create(projectId, userId, code);

        ApplyFields(ticket, data);

        db.Tickets.Add(ticket);
        var projectName = await db.Projects.Where(project => project.Id == projectId).Select(project => project.Name).SingleAsync();
        var recipients = await db.ProjectMembers.Where(item => item.ProjectId == projectId && item.UserId != userId && !item.User.IsBanned)
            .Select(item => item.UserId).ToListAsync();
        db.Notifications.AddRange(recipients.Select(recipientId => Notification.ForEvent(recipientId, "TicketCreated",
            $"В проекте «{projectName}» создан тикет {ticket.Code}: {ticket.Name}.")));

        await db.SaveChangesAsync();
        await transaction.CommitAsync();

        return await ReadResponseAsync(projectId, ticket.Id);
    }

    public async Task<PagedTicketsResponse> GetByProjectAsync(
        Guid userId,
        Guid projectId,
        TicketQueryRequest data)
    {
        await RequireMemberAsync(userId, projectId);
                
        Require(
            data.Page >= 1 &&
            data.PageSize >= 1 &&
            data.PageSize <= 100,
            400,
            "Некорректная пагинация.");

        Require(
            !data.Status.HasValue ||
            Enum.IsDefined(typeof(TicketStatus), data.Status.Value),
            400,
            "Некорректный статус.");

        Require(
            !data.Priority.HasValue ||
            Enum.IsDefined(typeof(TicketPriority), data.Priority.Value),
            400,
            "Некорректный приоритет.");

        var query = db.Tickets
            .AsNoTracking()
            .Where(item => item.ProjectId == projectId);

        query = data.Archived
            ? query.Where(item => item.ArchivedAt != null)
            : query.Where(item => item.ArchivedAt == null);

        if (data.Status.HasValue)
        {
            query = query.Where(item =>
                item.Status == data.Status.Value);
        }

        if (data.Priority.HasValue)
        {
            query = query.Where(item =>
                item.Priority == data.Priority.Value);
        }

        if (data.SoftwareId.HasValue)
        {
            query = query.Where(item =>
                item.SoftwareId == data.SoftwareId.Value);
        }

        if (data.AssignedToId.HasValue)
        {
            query = query.Where(item =>
                item.Assignments.Any(assignment =>
                    assignment.IsActive &&
                    assignment.AssignedToId == data.AssignedToId.Value));
        }

        if (data.Mine)
        {
            query = query.Where(item =>
                item.Assignments.Any(assignment =>
                    assignment.IsActive &&
                    assignment.AssignedToId == userId));
        }

        if (data.Plan)
        {
            query = query.Where(item =>
                item.Deadline != null &&
                item.Assignments.Any(assignment => assignment.IsActive));
        }

        if ((data.Mine || data.Plan) && !data.Status.HasValue)
        {
            query = query.Where(item =>
                item.Status != TicketStatus.Closed);
        }

        if (!string.IsNullOrWhiteSpace(data.Search))
        {
            var search = data.Search.Trim().ToLowerInvariant();

            query = query.Where(item =>
                item.Name.ToLower().Contains(search) ||
                item.Code.ToLower().Contains(search));
        }

        var total = await query.CountAsync();

        var offset = ((long)data.Page - 1) * data.PageSize;

        Require(
            offset <= int.MaxValue,
            400,
            "Слишком большой номер страницы.");

        var ordered = data.Plan
            ? query.OrderBy(item => item.Deadline)
                .ThenBy(item => item.Id)
            : query.OrderByDescending(item => item.CreatedAt)
                .ThenBy(item => item.Id);

        return new PagedTicketsResponse
        {
            Total = total,
            Page = data.Page,
            PageSize = data.PageSize,
            Items = await ordered
                .Skip((int)offset)
                .Take(data.PageSize)
                .Select(ResponseProjection)
                .ToListAsync()
        };
    }

    public async Task<TicketResponse> GetByIdAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId)
    {
        await RequireMemberAsync(userId, projectId);

        return await ReadResponseAsync(projectId, ticketId);
    }

    public async Task<TicketResponse> UpdateAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId,
        UpdateTicketRequest data)
    {
        await MutateAsync(
            userId,
            projectId,
            ticketId,
            async (member, ticket) =>
            {
                RequireEditable(ticket);
                RequireReporter(member);

                Require(
                    member.Role == ProjectRole.Manager ||
                    ticket.CreatorId == userId,
                    403,
                    "Тестировщик может редактировать только свой тикет.");

                Require(
                    (ticket.Status == TicketStatus.New || ticket.Status == TicketStatus.UnderRevision),
                    409,
                    "Изменять исходные поля можно до начала работы или после возврата на доработку.");

                await ValidateSoftwareAsync(projectId, data.SoftwareId);

                ValidatePriority(data.Priority);

                ApplyFields(ticket, data);
            });

        return await ReadResponseAsync(projectId, ticketId);
    }

    public async Task<TicketResponse> PlanAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId,
        PlanTicketRequest data)
    {
        await MutateAsync(
            userId,
            projectId,
            ticketId,
            async (member, ticket) =>
            {
                RequireManager(member);
                RequireEditable(ticket);

                Require(
                    ticket.Status != TicketStatus.UnderReview,
                    409,
                    "Нельзя переназначать тикет во время проверки.");

                Require(
                    data.AssignedToId.HasValue &&
                    data.AssignedToId.Value != Guid.Empty,
                    400,
                    "Укажите разработчика.");

                Require(
                    data.Deadline.HasValue &&
                    data.Deadline.Value.Kind == DateTimeKind.Utc,
                    400,
                    "Передайте срок в UTC, например 2027-01-15T12:00:00Z.");

                Require(
                    data.Deadline.Value > DateTime.UtcNow,
                    400,
                    "Срок должен быть в будущем.");

                Require(
                    !string.IsNullOrWhiteSpace(data.PlanningReason),
                    400,
                    "Укажите основание планирования.");

                var developerExists = await db.ProjectMembers.AnyAsync(
                    item =>
                        item.ProjectId == projectId &&
                        item.UserId == data.AssignedToId.Value &&
                        item.Role == ProjectRole.Developer);

                Require(
                    developerExists,
                    400,
                    "Исполнитель должен быть разработчиком этого проекта.");

                var active = ticket.Assignments
                    .SingleOrDefault(item => item.IsActive);

                if (active == null ||
                    active.AssignedToId != data.AssignedToId.Value)
                {
                    if (active != null)
                    {
                        active.Deactivate();

                        await db.SaveChangesAsync();
                    }

                    active = TicketAssignment.Create(ticket.Id, userId, data.AssignedToId.Value);

                    db.TicketAssignments.Add(active);
                }

                ticket.SetPlanning(data.Deadline.Value, data.PlanningReason.Trim());

                db.Notifications.Add(Notification.ForAssignment(
                    data.AssignedToId.Value, active.Id,
                    $"Вам назначен тикет {ticket.Code}. Срок: {ticket.Deadline:O}"));
            });

        return await ReadResponseAsync(projectId, ticketId);
    }

    public async Task<TicketResponse> ChangeStatusAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId,
        ChangeTicketStatusRequest data)
    {
        await MutateAsync(
            userId,
            projectId,
            ticketId,
            (member, ticket) =>
            {
                RequireEditable(ticket);

                Require(
                    data.Status.HasValue &&
                    Enum.IsDefined(typeof(TicketStatus), data.Status.Value),
                    400,
                    "Укажите корректный статус.");

                var next = data.Status.Value;
                var old = ticket.Status;
                var allowed = (old, next) switch
                {
                    (TicketStatus.New, TicketStatus.InProgress) => true,

                    (TicketStatus.InProgress, TicketStatus.UnderReview) => true,

                    (TicketStatus.UnderRevision, TicketStatus.InProgress) => true,

                    (TicketStatus.UnderRevision, TicketStatus.UnderReview) => true,

                    (TicketStatus.UnderReview, TicketStatus.Closed) => true,

                    (TicketStatus.UnderReview, TicketStatus.UnderRevision) => true,

                    _ => false
                };

                Require(
                    allowed,
                    409,
                    $"Переход {old} → {next} недоступен.");

                var active = ticket.Assignments
                    .SingleOrDefault(item => item.IsActive);

                if (next == TicketStatus.InProgress ||
                    next == TicketStatus.UnderReview)
                {
                    Require(
                        member.Role == ProjectRole.Developer &&
                        active?.AssignedToId == userId,
                        403,
                        "Это действие доступно только назначенному разработчику.");
                }
                else
                {
                    RequireReporter(member);

                    Require(
                        active?.AssignedToId != userId,
                        403,
                        "Исполнитель не может проверять собственное исправление.");
                }

                if (next == TicketStatus.UnderReview)
                {
                    Require(
                        !string.IsNullOrWhiteSpace(data.FixDescription),
                        400,
                        "Для отправки на проверку опишите исправление.");

                    Require(
                        string.IsNullOrWhiteSpace(data.CommitUrl) ||
                        IsHttpUrl(data.CommitUrl),
                        400,
                        "Ссылка на коммит должна использовать HTTP или HTTPS.");

                    ticket.SetFixDetails(data.FixDescription!.Trim(), Clean(data.CommitUrl),
                        Clean(data.TestBuild), Clean(data.FixRelease));
                }

                if (next == TicketStatus.UnderRevision)
                {
                    Require(
                        !string.IsNullOrWhiteSpace(data.ReturnReason),
                        400,
                        "Для возврата на доработку укажите причину.");

                    ticket.SetReturnReason(data.ReturnReason!.Trim());
                }

                if (next == TicketStatus.Closed &&
                    !string.IsNullOrWhiteSpace(data.FixRelease))
                {
                    ticket.SetFixRelease(data.FixRelease.Trim());
                }

                ticket.ChangeStatus(next);

                db.TicketStatusHistories.Add(TicketStatusHistory.Create(ticket.Id, userId, old, next));

                return Task.CompletedTask;
            });

        return await ReadResponseAsync(projectId, ticketId);
    }


    public Task ArchiveAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId)
    {
        return MutateAsync(
            userId,
            projectId,
            ticketId,
            (member, ticket) =>
            {
                RequireReporter(member);

                Require(
                    ticket.Status == TicketStatus.Closed,
                    409,
                    "Архивировать можно только закрытый тикет.");

                ticket.Archive();

                return Task.CompletedTask;
            });
    }

    public Task RestoreAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId)
    {
        return MutateAsync(
            userId,
            projectId,
            ticketId,
            (member, ticket) =>
            {
                RequireManager(member);

                ticket.RestoreFromArchive();

                return Task.CompletedTask;
            });
    }
    public async Task DeleteFromArchiveAsync(Guid userId, Guid projectId, Guid ticketId)
    {
        var files = new List<Guid>();
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockProjectAsync(projectId);
            var member = await RequireMemberAsync(userId, projectId);
            RequireManager(member);

            var ticket = await db.Tickets
                .Include(item => item.Attachments)
                .Include(item => item.Assignments)
                .Include(item => item.StatusHistory)
                .SingleOrDefaultAsync(item => item.ProjectId == projectId && item.Id == ticketId);

            Require(ticket != null, 404, "Тикет не найден.");
            Require(ticket.ArchivedAt != null && ticket.Status == TicketStatus.Closed,
                409, "Удалить можно только закрытый архивный тикет.");

            var notifications = await db.Notifications
                .Where(item => item.Assignment != null && item.Assignment.TicketId == ticketId)
                .ToListAsync();

            files.AddRange(ticket.Attachments.Select(item => item.Id));
            ticket.DeleteFromArchive();
            db.Notifications.RemoveRange(notifications);
            db.TicketStatusHistories.RemoveRange(ticket.StatusHistory);
            db.Attachments.RemoveRange(ticket.Attachments);
            db.TicketAssignments.RemoveRange(ticket.Assignments);
            db.Tickets.Remove(ticket);
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }

        foreach (var id in files)
        {
            attachmentStorage.DeleteIfExists(id);
        }
    }

    public async Task<List<TicketStatusHistoryResponse>> GetHistoryAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId)
    {
        await RequireReadableTicketAsync(userId, projectId, ticketId);

        return await db.TicketStatusHistories
            .AsNoTracking()
            .Where(item => item.TicketId == ticketId)
            .OrderBy(item => item.ChangedAt)
            .ThenBy(item => item.Id)
            .Select(item => new TicketStatusHistoryResponse
            {
                Id = item.Id,
                OldStatus = item.OldStatus,
                NewStatus = item.NewStatus,
                ChangedAt = item.ChangedAt,
                EditorId = item.EditorId,
                EditorName = item.Editor.Name
            })
            .ToListAsync();
    }


    public async Task<List<TicketAssignmentResponse>> GetAssignmentsAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId)
    {
        await RequireReadableTicketAsync(userId, projectId, ticketId);

        return await db.TicketAssignments
            .AsNoTracking()
            .Where(item => item.TicketId == ticketId)
            .OrderByDescending(item => item.AssignedAt)
            .ThenBy(item => item.Id)
            .Select(item => new TicketAssignmentResponse
            {
                Id = item.Id,
                AssignedAt = item.AssignedAt,
                IsActive = item.IsActive,
                AssignedById = item.AssignedById,
                AssignedByName = item.AssignedBy.Name,
                AssignedToId = item.AssignedToId,
                AssignedToName = item.AssignedTo.Name
            })
            .ToListAsync();
    }

    public async Task<List<TicketAttachmentResponse>> GetAttachmentsAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId)
    {
        await RequireReadableTicketAsync(userId, projectId, ticketId);

        return await db.Attachments
            .AsNoTracking()
            .Where(item => item.TicketId == ticketId)
            .OrderBy(item => item.FileName)
            .ThenBy(item => item.Id)
            .Select(item => new TicketAttachmentResponse
            {
                Id = item.Id,
                FileName = item.FileName,
                Type = item.Type,
                Link = item.Link
            })
            .ToListAsync();
    }

    public async Task<TicketAttachmentResponse> AddAttachmentAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId,
        AddTicketAttachmentRequest data)
    {
        var attachment = Attachment.Create(ticketId, data.FileName.Trim(), data.Type.Trim(), data.Link.Trim());


        await MutateAsync(
            userId,
            projectId,
            ticketId,
            (member, ticket) =>
            {
                RequireEditable(ticket);
                Require(
                    IsHttpUrl(attachment.Link),
                    400,
                    "Ссылка на вложение должна использовать HTTP или HTTPS.");

                db.Attachments.Add(attachment);

                return Task.CompletedTask;
            });

        return new TicketAttachmentResponse
        {
            Id = attachment.Id,
            FileName = attachment.FileName,
            Type = attachment.Type,
            Link = attachment.Link
        };
    }

    public async Task RemoveAttachmentAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId,
        Guid attachmentId)
    {
        await MutateAsync(
            userId,
            projectId,
            ticketId,
            async (member, ticket) =>
            {
                RequireEditable(ticket);

                Require(
                    member.Role == ProjectRole.Manager ||
                    ticket.CreatorId == userId,
                    403,
                    "Удалять вложения может менеджер или автор тикета.");

                var attachment = await db.Attachments
                    .SingleOrDefaultAsync(item =>
                        item.TicketId == ticketId &&
                        item.Id == attachmentId);

                Require(
                    attachment != null,
                    404,
                    "Вложение не найдено.");

                db.Attachments.Remove(attachment!);
            });

        attachmentStorage.DeleteIfExists(attachmentId);
    }


    private async Task MutateAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId,
        Func<ProjectMember, Ticket, Task> action)
    {
        await using var transaction =
            await db.Database.BeginTransactionAsync();

        await LockProjectAsync(projectId);

        var member = await RequireMemberAsync(userId, projectId);

        var ticket = await db.Tickets
            .Include(item => item.Assignments)
            .SingleOrDefaultAsync(item =>
                item.ProjectId == projectId &&
                item.Id == ticketId);

        Require(
            ticket != null,
            404,
            "Тикет не найден.");

        await action(member, ticket!);

        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    private async Task LockProjectAsync(Guid projectId)
    {
        var projects = await db.Projects
            .FromSqlInterpolated(
                $"SELECT * FROM projects WHERE \"Id\" = {projectId} FOR UPDATE")
            .AsNoTracking()
            .ToListAsync();

        Require(
            projects.Count != 0,
            404,
            "Проект не найден.");
    }

    private async Task<ProjectMember> RequireMemberAsync(
        Guid userId,
        Guid projectId)
    {
        var member = await db.ProjectMembers
            .AsNoTracking()
            .SingleOrDefaultAsync(item =>
                item.ProjectId == projectId &&
                item.UserId == userId);

        Require(
            member != null,
            404,
            "Проект не найден.");

        return member!;
    }

    private async Task RequireReadableTicketAsync(
        Guid userId,
        Guid projectId,
        Guid ticketId)
    {
        await RequireMemberAsync(userId, projectId);

        var exists = await db.Tickets.AnyAsync(item =>
            item.ProjectId == projectId &&
            item.Id == ticketId);

        Require(
            exists,
            404,
            "Тикет не найден.");
    }

    private async Task ValidateSoftwareAsync(
        Guid projectId,
        Guid? softwareId)
    {
        Require(
            softwareId.HasValue &&
            softwareId.Value != Guid.Empty,
            400,
            "Укажите ПО.");

        var exists = await db.SoftwareItems.AnyAsync(item =>
            item.ProjectId == projectId &&
            item.Id == softwareId.Value);

        Require(
            exists,
            400,
            "ПО не найдено в этом проекте.");
    }

    private static void ValidatePriority(TicketPriority? priority)
    {
        Require(
            priority.HasValue &&
            Enum.IsDefined(typeof(TicketPriority), priority.Value),
            400,
            "Укажите корректный приоритет.");
    }

    private static void ApplyFields(
        Ticket ticket,
        CreateTicketRequest data)
    {
        ticket.UpdateDetails(data.Name.Trim(), data.Description.Trim(),
            data.ReproductionSteps.Trim(), data.ExpectedResult.Trim(),
            data.ActualResult.Trim(), data.SoftwareId!.Value,
            data.AffectedVersion.Trim(), data.Priority!.Value);
    }

    private static void RequireEditable(Ticket ticket)
    {
        Require(
            ticket.ArchivedAt == null,
            409,
            "Архивный тикет нельзя изменять.");

        Require(
            ticket.Status != TicketStatus.Closed,
            409,
            "Закрытый тикет нельзя изменять.");
    }

    private static void RequireManager(ProjectMember member)
    {
        Require(
            member.Role == ProjectRole.Manager,
            403,
            "Действие доступно только менеджеру.");
    }

    private static void RequireReporter(ProjectMember member)
    {
        Require(
            member.Role == ProjectRole.Manager ||
            member.Role == ProjectRole.Tester,
            403,
            "Действие доступно менеджеру или тестировщику.");
    }

    private static void Require(
        [DoesNotReturnIf(false)] bool condition,
        int statusCode,
        string message)
    {
        if (!condition)
        {
            throw new TicketOperationException(statusCode, message);
        }
    }

    private static string? Clean(string? value)
    {
        return string.IsNullOrWhiteSpace(value)
            ? null
            : value.Trim();
    }

    private static bool IsHttpUrl(string value)
    {
        return Uri.TryCreate(
                value.Trim(),
                UriKind.Absolute,
                out var uri) &&
            (uri.Scheme == Uri.UriSchemeHttp ||
             uri.Scheme == Uri.UriSchemeHttps);
    }

    private async Task<TicketResponse> ReadResponseAsync(
        Guid projectId,
        Guid ticketId)
    {
        var response = await db.Tickets
            .AsNoTracking()
            .Where(item =>
                item.ProjectId == projectId &&
                item.Id == ticketId)
            .Select(ResponseProjection)
            .SingleOrDefaultAsync();

        Require(
            response != null,
            404,
            "Тикет не найден.");

        return response!;
    }

    private static readonly Expression<Func<Ticket, TicketResponse>>
        ResponseProjection = ticket => new TicketResponse
        {
            Id = ticket.Id,
            Code = ticket.Code,
            Name = ticket.Name,
            Description = ticket.Description,
            ReproductionSteps = ticket.ReproductionSteps,
            ExpectedResult = ticket.ExpectedResult,
            ActualResult = ticket.ActualResult,
            AffectedVersion = ticket.AffectedVersion,
            Priority = ticket.Priority,
            Status = ticket.Status,
            Deadline = ticket.Deadline,
            CreatedAt = ticket.CreatedAt,
            ArchivedAt = ticket.ArchivedAt,
            ProjectId = ticket.ProjectId,
            SoftwareId = ticket.SoftwareId,
            SoftwareName = ticket.Software.Name,
            CreatorId = ticket.CreatorId,
            CreatorName = ticket.Creator.Name,
            AssignedToId = ticket.Assignments
                .Where(item => item.IsActive)
                .Select(item => (Guid?)item.AssignedToId)
                .FirstOrDefault(),
            AssignedToName = ticket.Assignments
                .Where(item => item.IsActive)
                .Select(item => item.AssignedTo.Name)
                .FirstOrDefault(),
            PlanningReason = ticket.PlanningReason,
            FixDescription = ticket.FixDescription,
            CommitUrl = ticket.CommitUrl,
            TestBuild = ticket.TestBuild,
            FixRelease = ticket.FixRelease,
            ReturnReason = ticket.ReturnReason
        };
    public async Task<TicketResponse> TakeAsync(Guid userId, Guid projectId, Guid ticketId)
    {
        await MutateAsync(userId, projectId, ticketId, (member, ticket) =>
        {
            RequireEditable(ticket);
            Require(member.Role == ProjectRole.Developer, 403, "Взять тикет может только разработчик проекта.");
            Require(ticket.Status == TicketStatus.New || ticket.Status == TicketStatus.UnderRevision,
                409, "Этот тикет нельзя взять в разработку.");
            Require(!ticket.Assignments.Any(item => item.IsActive), 409, "У тикета уже есть исполнитель.");
            db.TicketAssignments.Add(TicketAssignment.Create(ticket.Id, userId, userId));
            var previous = ticket.Status;
            ticket.ChangeStatus(TicketStatus.InProgress);
            db.TicketStatusHistories.Add(TicketStatusHistory.Create(ticket.Id, userId, previous, ticket.Status));
            return Task.CompletedTask;
        });
        return await ReadResponseAsync(projectId, ticketId);
    }

    public async Task<TicketResponse> RefuseAsync(Guid userId, Guid projectId, Guid ticketId)
    {
        await MutateAsync(userId, projectId, ticketId, (member, ticket) =>
        {
            RequireEditable(ticket);
            Require(member.Role == ProjectRole.Developer, 403, "Отказаться может только разработчик проекта.");
            var assignment = ticket.Assignments.SingleOrDefault(item => item.IsActive);
            Require(assignment != null && assignment.AssignedToId == userId, 403, "Вы не назначены на этот тикет.");
            Require(ticket.Status != TicketStatus.UnderReview, 409, "Тикет уже передан на проверку.");
            assignment.Deactivate();
            if (ticket.Status != TicketStatus.New)
            {
                var previous = ticket.Status;
                ticket.ChangeStatus(TicketStatus.New);
                db.TicketStatusHistories.Add(TicketStatusHistory.Create(ticket.Id, userId, previous, ticket.Status));
            }
            return Task.CompletedTask;
        });
        return await ReadResponseAsync(projectId, ticketId);
    }

}