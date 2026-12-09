using Bugtrack.Api.Classes;
using Bugtrack.Api.Data;
using Bugtrack.Api.Enums;
using Microsoft.EntityFrameworkCore;

public class SupportService : ISupportService
{
    private readonly AppDbContext db;

    public SupportService(AppDbContext db)
    {
        this.db = db;
    }

    public async Task<SupportResponse> CreateAsync(
        Guid userId,
        CreateSupportRequest data)
    {
        var author = await db.Users
            .SingleOrDefaultAsync(item => item.Id == userId);

        if (author == null)
        {
            throw new TicketOperationException(
                401,
                "Пользователь не найден.");
        }

        var message = SupportMessage.Create(data.Text, author);

        var admins = await db.Users
            .Where(item =>
                item.SystemRole == SystemRole.Admin &&
                item.Id != userId)
            .ToListAsync();

        foreach (var admin in admins)
        {
            message.WriteText(data.Text, author, admin);
        }

        db.SupportMessages.Add(message);
        await db.SaveChangesAsync();

        return new SupportResponse
        {
            Id = message.Id,
            Text = message.Text,
            CreatedAt = message.CreatedAt,
            AuthorId = message.AuthorId,
            AuthorName = author.Name
        };
    }

    public async Task<SupportMessagesResponseDto> GetAsync(
        Guid userId,
        int page,
        int perPage)
    {
        var isAdmin = await db.Users.AnyAsync(item =>
            item.Id == userId &&
            item.SystemRole == SystemRole.Admin);

        var query = db.SupportMessages.AsNoTracking();

        if (!isAdmin)
        {
            query = query.Where(item => item.AuthorId == userId ||
                (item.ReplyTo != null && item.ReplyTo.AuthorId == userId));
        }

        var total = await query.CountAsync();

        var totalPages = (int)Math.Ceiling((double)total / perPage);

        var messages = new List<SupportResponse>();

        if (page <= totalPages)
        {
            messages = await query
                .OrderByDescending(item => item.CreatedAt)
                .ThenBy(item => item.Id)
                .Skip((page - 1) * perPage)
                .Take(perPage)
                .Select(item => new SupportResponse
                {
                    Id = item.Id,
                    ReplyToId = item.ReplyToId,
                    Text = item.Text,
                    CreatedAt = item.CreatedAt,
                    AuthorId = item.AuthorId,
                    AuthorName = item.Author.Name
                })
                .ToListAsync();
        }

        return new SupportMessagesResponseDto
        {
            Pagination = new PaginationDto
            {
                Total = total,
                Page = page,
                PerPage = messages.Count,
                TotalPages = totalPages
            },
            Messages = messages
        };
    }

    public async Task<SupportResponse> GetByIdAsync(
        Guid userId,
        Guid messageId)
    {
        var isAdmin = await db.Users.AnyAsync(item =>
            item.Id == userId &&
            item.SystemRole == SystemRole.Admin);

        var message = await db.SupportMessages
            .AsNoTracking()
            .Where(item =>
                item.Id == messageId &&
                (isAdmin || item.AuthorId == userId || (item.ReplyTo != null && item.ReplyTo.AuthorId == userId)))
            .Select(item => new SupportResponse
            {
                Id = item.Id,
                ReplyToId = item.ReplyToId,
                Text = item.Text,
                CreatedAt = item.CreatedAt,
                AuthorId = item.AuthorId,
                AuthorName = item.Author.Name
            })
            .SingleOrDefaultAsync();

        if (message == null)
        {
            throw new TicketOperationException(
                404,
                "Обращение не найдено.");
        }

        return message;
    }

    public async Task<SupportResponse> ReplyAsync(Guid adminId, Guid messageId, CreateSupportRequest data)
    {
        var admin = await db.Users.SingleOrDefaultAsync(user => user.Id == adminId);
        if (admin == null || admin.SystemRole != SystemRole.Admin || admin.IsBanned)
        {
            throw new TicketOperationException(403, "Отвечать может только администратор.");
        }

        var original = await db.SupportMessages.Include(message => message.Author)
            .SingleOrDefaultAsync(message => message.Id == messageId && message.ReplyToId == null);
        if (original == null)
        {
            throw new TicketOperationException(404, "Обращение не найдено.");
        }

        var reply = SupportMessage.Create(data.Text, admin);
        reply.ReplyToMessage(original);
        reply.WriteText(data.Text, admin, original.Author);
        db.SupportMessages.Add(reply);
        await db.SaveChangesAsync();
        return await GetByIdAsync(adminId, reply.Id);
    }

}