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
                !item.IsBanned && item.Id != userId)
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
        if (!await IsAdminAsync(adminId))
            throw new TicketOperationException(403, "Отвечать может только администратор.");
        return await SendChatMessageAsync(adminId, messageId, data);
    }

    public async Task<SupportChatsResponse> GetChatsAsync(Guid userId, int page, int perPage)
    {
        ValidatePagination(page, perPage);
        var admin = await IsAdminAsync(userId);
        var query = db.SupportMessages.AsNoTracking().Where(message => message.ReplyToId == null);
        if (!admin) query = query.Where(message => message.AuthorId == userId);
        var total = await query.CountAsync();
        var chats = await ChatQuery(query, userId).OrderByDescending(chat => chat.LastMessageAt).ThenBy(chat => chat.Id)
            .Skip((page - 1) * perPage).Take(perPage).ToListAsync();
        return new SupportChatsResponse
        {
            Chats = chats,
            Pagination = MakePagination(total, page, perPage)
        };
    }

    public async Task<SupportChatMessagesResponse> GetChatMessagesAsync(Guid userId, Guid chatId, int page, int perPage)
    {
        ValidatePagination(page, perPage);
        var admin = await IsAdminAsync(userId);
        var roots = db.SupportMessages.AsNoTracking().Where(message => message.Id == chatId && message.ReplyToId == null);
        if (!admin) roots = roots.Where(message => message.AuthorId == userId);
        var chat = await ChatQuery(roots, userId).SingleOrDefaultAsync();
        if (chat == null) throw new TicketOperationException(404, "Чат не найден.");
        var query = db.SupportMessages.AsNoTracking().Where(message => message.Id == chatId || message.ReplyToId == chatId);
        var total = await query.CountAsync();
        var messages = await query.OrderByDescending(message => message.CreatedAt).ThenByDescending(message => message.Id)
            .Skip((page - 1) * perPage).Take(perPage).Select(message => new SupportResponse
            {
                Id = message.Id,
                Text = message.Text,
                ReplyToId = message.ReplyToId,
                CreatedAt = message.CreatedAt,
                AuthorId = message.AuthorId,
                AuthorName = message.Author.Name
            }).ToListAsync();
        return new SupportChatMessagesResponse
        {
            Chat = chat,
            Messages = messages,
            Pagination = MakePagination(total, page, perPage)
        };
    }

    public async Task<SupportResponse> SendChatMessageAsync(Guid userId, Guid chatId, CreateSupportRequest data)
    {
        var author = await db.Users.SingleOrDefaultAsync(user => user.Id == userId && !user.IsBanned);
        if (author == null) throw new TicketOperationException(401, "Пользователь недоступен.");
        var root = await db.SupportMessages.Include(message => message.Author)
            .SingleOrDefaultAsync(message => message.Id == chatId && message.ReplyToId == null);
        if (root == null || (author.SystemRole != SystemRole.Admin && root.AuthorId != userId))
            throw new TicketOperationException(404, "Чат не найден.");
        var message = SupportMessage.Create(data.Text, author);
        message.ReplyToMessage(root);
        if (root.AuthorId == userId)
        {
            var admins = await db.Users.Where(user => user.SystemRole == SystemRole.Admin && !user.IsBanned && user.Id != userId).ToListAsync();
            foreach (var admin in admins) message.WriteText(data.Text, author, admin);
        }
        else message.WriteText(data.Text, author, root.Author);
        db.SupportMessages.Add(message);
        await db.SaveChangesAsync();
        return await GetByIdAsync(userId, message.Id);
    }

    public async Task MarkChatReadAsync(Guid userId, Guid chatId, DateTime? through)
    {
        var admin = await IsAdminAsync(userId);
        if (!await db.SupportMessages.AnyAsync(message => message.Id == chatId && message.ReplyToId == null && (admin || message.AuthorId == userId)))
            throw new TicketOperationException(404, "Чат не найден.");
        var cutoff = through ?? DateTime.UtcNow;
        await db.Notifications.Where(notification => notification.RecipientId == userId && !notification.IsRead &&
            notification.SupportMessage != null && notification.SupportMessage.CreatedAt <= cutoff &&
            (notification.SupportMessage.Id == chatId || notification.SupportMessage.ReplyToId == chatId))
            .ExecuteUpdateAsync(update => update.SetProperty(notification => notification.IsRead, true));
    }

    private IQueryable<SupportChatResponse> ChatQuery(IQueryable<SupportMessage> roots, Guid userId)
    {
        return roots.Select(root => new SupportChatResponse
        {
            Id = root.Id,
            Subject = root.Text.Length > 80 ? root.Text.Substring(0, 80) : root.Text,
            AuthorId = root.AuthorId,
            AuthorName = root.Author.Name,
            AuthorEmail = root.Author.Email,
            CreatedAt = root.CreatedAt,
            LastMessageAt = db.SupportMessages.Where(message => message.Id == root.Id || message.ReplyToId == root.Id).Max(message => message.CreatedAt),
            MessageCount = db.SupportMessages.Count(message => message.Id == root.Id || message.ReplyToId == root.Id),
            UnreadCount = db.Notifications.Count(notification => notification.RecipientId == userId && !notification.IsRead &&
                notification.SupportMessage != null && (notification.SupportMessage.Id == root.Id || notification.SupportMessage.ReplyToId == root.Id))
        });
    }

    private Task<bool> IsAdminAsync(Guid userId)
    {
        return db.Users.AnyAsync(user => user.Id == userId && user.SystemRole == SystemRole.Admin && !user.IsBanned);
    }

    private static PaginationDto MakePagination(int total, int page, int perPage)
    {
        return new PaginationDto
        {
            Total = total, Page = page, PerPage = perPage,
            TotalPages = (int)Math.Ceiling((double)total / perPage)
        };
    }

    private static void ValidatePagination(int page, int perPage)
    {
        if (page < 1 || perPage < 1 || perPage > 100 || (long)(page - 1) * perPage > int.MaxValue)
            throw new TicketOperationException(400, "Некорректная страница или размер страницы.");
    }

}
