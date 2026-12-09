using Bugtrack.Api.Classes;
using Bugtrack.Api.Data;
using Bugtrack.Api.Enums;
using Microsoft.EntityFrameworkCore;
using Npgsql;
public class ProjectService : IProjectService
{
    private readonly AppDbContext db;
    private readonly AttachmentStorage storage;

    public ProjectService(AppDbContext db, AttachmentStorage storage)
    {
        this.db = db;
        this.storage = storage;
    }

    public async Task<Guid?> CreateAsync(
        Guid userId,
        CreateProjectRequest data)
    {
        var userExists = await db.Users.AnyAsync(
            user => user.Id == userId);

        if (!userExists)
        {
            return null;
        }

        var project = Project.Create(data.Name.Trim(), data.Description.Trim(), data.Link.Trim());

        project.AddMember(userId, ProjectRole.Manager);

        db.Projects.Add(project);
        await db.SaveChangesAsync();

        return project.Id;
    }

    public async Task<List<ProjectResponse>> GetMyProjectsAsync(
        Guid userId)
    {
        return await db.ProjectMembers
            .AsNoTracking()
            .Where(member => member.UserId == userId)
            .OrderByDescending(member => member.Project.CreatedAt)
            .Select(member => new ProjectResponse
            {
                Id = member.Project.Id,
                Name = member.Project.Name,
                Description = member.Project.Description,
                Link = member.Project.Link,
                CreatedAt = member.Project.CreatedAt,
                Role = member.Role
            })
            .ToListAsync();
    }


    public async Task<ProjectResponse?> GetByIdAsync(
        Guid userId,
        Guid projectId)
    {
        return await db.ProjectMembers
            .AsNoTracking()
            .Where(member =>
                member.UserId == userId &&
                member.ProjectId == projectId)
            .Select(member => new ProjectResponse
            {
                Id = member.Project.Id,
                Name = member.Project.Name,
                Description = member.Project.Description,
                Link = member.Project.Link,
                CreatedAt = member.Project.CreatedAt,
                Role = member.Role
            })
            .SingleOrDefaultAsync();
    }

    public async Task<List<ProjectMemberResponse>?> GetMembersAsync(
    Guid userId,
    Guid projectId)
    {
        var isMember = await db.ProjectMembers.AnyAsync(member =>
            member.ProjectId == projectId &&
            member.UserId == userId);

        if (!isMember)
        {
            return null;
        }

        return await db.ProjectMembers
            .AsNoTracking()
            .Where(member => member.ProjectId == projectId)
            .OrderBy(member => member.User.Name)
            .Select(member => new ProjectMemberResponse
            {
                UserId = member.UserId,
                Name = member.User.Name,
                Email = member.User.Email,
                Role = member.Role
            })
            .ToListAsync();
    }


    public async Task<AddProjectMemberResult> AddMemberAsync(
        Guid userId,
        Guid projectId,
        AddProjectMemberRequest data)
    {
        var currentMember = await db.ProjectMembers
            .AsNoTracking()
            .SingleOrDefaultAsync(member =>
                member.ProjectId == projectId &&
                member.UserId == userId);

        if (currentMember == null)
        {
            return AddProjectMemberResult.ProjectNotFound;
        }

        if (currentMember.Role != ProjectRole.Manager)
        {
            return AddProjectMemberResult.Forbidden;
        }

        if (data.Role == null ||
            !Enum.IsDefined(typeof(ProjectRole), data.Role.Value))
        {
            return AddProjectMemberResult.InvalidRole;
        }

        var email = data.Email.Trim().ToLowerInvariant();

        var user = await db.Users
            .AsNoTracking()
            .SingleOrDefaultAsync(user => user.Email == email);

        if (user == null)
        {
            return AddProjectMemberResult.UserNotFound;
        }

        var alreadyMember = await db.ProjectMembers.AnyAsync(member =>
            member.ProjectId == projectId &&
            member.UserId == user.Id);

        if (alreadyMember)
        {
            return AddProjectMemberResult.AlreadyMember;
        }

        var member = ProjectMember.Create(projectId, user.Id, data.Role.Value);

        db.ProjectMembers.Add(member);
        var projectName = await db.Projects.Where(project => project.Id == projectId).Select(project => project.Name).SingleAsync();
        var notification = Notification.ForEvent(user.Id, "ProjectMemberAdded",
            $"Вас добавили в проект «{projectName}». Ваша роль: {RoleName(data.Role.Value)}.");
        db.Notifications.Add(notification);

        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is PostgresException postgres &&
                postgres.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            db.Entry(member).State = EntityState.Detached;
            db.Entry(notification).State = EntityState.Detached;
            return AddProjectMemberResult.AlreadyMember;
        }

        return AddProjectMemberResult.Success;
    }



    public Task<ChangeProjectMemberResult> ChangeMemberRoleAsync(
        Guid userId,
        Guid projectId,
        Guid memberId,
        ChangeProjectMemberRoleRequest data)
    {
        if (data.Role == null ||
            !Enum.IsDefined(typeof(ProjectRole), data.Role.Value))
        {
            return Task.FromResult(ChangeProjectMemberResult.InvalidRole);
        }

        return ChangeMemberAsync(
            userId,
            projectId,
            memberId,
            data.Role.Value);
    }

    public Task<ChangeProjectMemberResult> RemoveMemberAsync(
        Guid userId,
        Guid projectId,
        Guid memberId)
    {
        return ChangeMemberAsync(
            userId,
            projectId,
            memberId,
            null);
    }

    private async Task<ChangeProjectMemberResult> ChangeMemberAsync(
        Guid userId,
        Guid projectId,
        Guid memberId,
        ProjectRole? newRole)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();

        var projects = await db.Projects
            .FromSqlInterpolated(
                $"SELECT * FROM projects WHERE \"Id\" = {projectId} FOR UPDATE")
            .AsNoTracking()
            .ToListAsync();

        if (projects.Count == 0)
        {
            return ChangeProjectMemberResult.ProjectNotFound;
        }

        var currentMember = await db.ProjectMembers
            .SingleOrDefaultAsync(member =>
                member.ProjectId == projectId &&
                member.UserId == userId);

        if (currentMember == null)
        {
            return ChangeProjectMemberResult.ProjectNotFound;
        }

        if (currentMember.Role != ProjectRole.Manager)
        {
            return ChangeProjectMemberResult.Forbidden;
        }

        var targetMember = await db.ProjectMembers
            .SingleOrDefaultAsync(member =>
                member.ProjectId == projectId &&
                member.UserId == memberId);

        if (targetMember == null)
        {
            return ChangeProjectMemberResult.MemberNotFound;
        }

        if (targetMember.Role == ProjectRole.Manager &&
            newRole != ProjectRole.Manager)
        {
            var managerCount = await db.ProjectMembers.CountAsync(member =>
                member.ProjectId == projectId &&
                member.Role == ProjectRole.Manager);

            if (managerCount <= 1)
            {
                return ChangeProjectMemberResult.LastManager;
            }
        }

        if (newRole == null)
        {
            db.ProjectMembers.Remove(targetMember);
        }
        else
        {
            if (targetMember.Role != newRole.Value)
            {
                var previousRole = targetMember.Role;
                targetMember.ChangeRole(newRole.Value);
                db.Notifications.Add(Notification.ForEvent(memberId, "ProjectRoleChanged",
                    $"В проекте «{projects[0].Name}» ваша роль изменена: {RoleName(previousRole)} → {RoleName(newRole.Value)}."));
            }
        }

        await db.SaveChangesAsync();
        await transaction.CommitAsync();

        return ChangeProjectMemberResult.Success;
    }

    public async Task<ProjectResponse> UpdateAsync(
        Guid userId,
        Guid projectId,
        UpdateProjectRequest data)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();

        var projects = await db.Projects
            .FromSqlInterpolated(
                $"SELECT * FROM projects WHERE \"Id\" = {projectId} FOR UPDATE")
            .ToListAsync();

        var project = projects.SingleOrDefault();

        var member = await db.ProjectMembers
            .AsNoTracking()
            .SingleOrDefaultAsync(item =>
                item.ProjectId == projectId &&
                item.UserId == userId);

        if (project == null || member == null)
        {
            throw new TicketOperationException(
                404,
                "Проект не найден.");
        }

        if (member.Role != ProjectRole.Manager)
        {
            throw new TicketOperationException(
                403,
                "Редактировать проект может только менеджер.");
        }

        project.UpdateDetails(data.Name.Trim(), data.Description.Trim(), data.Link.Trim());

        await db.SaveChangesAsync();
        await transaction.CommitAsync();

        return new ProjectResponse
        {
            Id = project.Id,
            Name = project.Name,
            Description = project.Description,
            Link = project.Link,
            CreatedAt = project.CreatedAt,
            Role = member.Role
        };
    }
    public async Task LeaveAsync(Guid userId, Guid projectId)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await LockAsync(projectId);
        var member = await db.ProjectMembers.SingleOrDefaultAsync(item => item.ProjectId == projectId && item.UserId == userId);
        if (member == null) throw new TicketOperationException(404, "Проект не найден.");
        if (member.Role == ProjectRole.Manager &&
            await db.ProjectMembers.CountAsync(item => item.ProjectId == projectId && item.Role == ProjectRole.Manager) <= 1)
        {
            throw new TicketOperationException(409, "Сначала назначьте другого руководителя.");
        }
        var hasWork = await db.TicketAssignments.AnyAsync(item => item.AssignedToId == userId && item.IsActive &&
            item.Ticket.ProjectId == projectId && item.Ticket.ArchivedAt == null && item.Ticket.Status != TicketStatus.Closed);
        if (hasWork) throw new TicketOperationException(409, "Сначала завершите работу или откажитесь от назначенных тикетов.");
        db.ProjectMembers.Remove(member);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    public async Task DeleteAsync(Guid userId, Guid projectId)
    {
        var fileIds = new List<Guid>();
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockAsync(projectId);
            var member = await db.ProjectMembers.SingleOrDefaultAsync(item => item.ProjectId == projectId && item.UserId == userId);
            if (member == null) throw new TicketOperationException(404, "Проект не найден.");
            if (member.Role != ProjectRole.Manager) throw new TicketOperationException(403, "Удалить проект может только руководитель.");
            var notifications = await db.Notifications.Where(item => item.Assignment != null && item.Assignment.Ticket.ProjectId == projectId).ToListAsync();
            var attachments = await db.Attachments.Where(item => item.Ticket.ProjectId == projectId).ToListAsync();
            var histories = await db.TicketStatusHistories.Where(item => item.Ticket.ProjectId == projectId).ToListAsync();
            var assignments = await db.TicketAssignments.Where(item => item.Ticket.ProjectId == projectId).ToListAsync();
            var tickets = await db.Tickets.Where(item => item.ProjectId == projectId).ToListAsync();
            var software = await db.SoftwareItems.Where(item => item.ProjectId == projectId).ToListAsync();
            var members = await db.ProjectMembers.Where(item => item.ProjectId == projectId).ToListAsync();
            var project = await db.Projects.SingleAsync(item => item.Id == projectId);
            fileIds.AddRange(attachments.Select(item => item.Id));
            db.Notifications.AddRange(members.Select(recipient => Notification.ForEvent(recipient.UserId, "ProjectDeleted",
                $"Проект «{project.Name}» полностью удалён руководителем.")));
            db.Notifications.RemoveRange(notifications);
            db.Attachments.RemoveRange(attachments);
            db.TicketStatusHistories.RemoveRange(histories);
            db.TicketAssignments.RemoveRange(assignments);
            db.Tickets.RemoveRange(tickets);
            db.SoftwareItems.RemoveRange(software);
            db.ProjectMembers.RemoveRange(members);
            db.Projects.Remove(project);
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }
        foreach (var id in fileIds) storage.DeleteIfExists(id);
    }

    private static string RoleName(ProjectRole role) => role switch
    {
        ProjectRole.Manager => "Руководитель",
        ProjectRole.Tester => "Тестировщик",
        _ => "Разработчик"
    };

    private async Task LockAsync(Guid projectId)
    {
        var rows = await db.Projects.FromSqlInterpolated(
            $"SELECT * FROM projects WHERE \"Id\" = {projectId} FOR UPDATE").AsNoTracking().ToListAsync();
        if (rows.Count == 0) throw new TicketOperationException(404, "Проект не найден.");
    }

}