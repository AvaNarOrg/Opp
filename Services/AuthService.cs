using Bugtrack.Api.Classes;
using Bugtrack.Api.Data;
using Bugtrack.Api.Enums;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

public class AuthService : IAuthService
{
    private readonly AppDbContext db;
    private readonly IPasswordHasher<User> passwordHasher;
    private readonly ITokenService tokenService;

    public AuthService(
        AppDbContext db,
        IPasswordHasher<User> passwordHasher,
        ITokenService tokenService)
    {
        this.db = db;
        this.passwordHasher = passwordHasher;
        this.tokenService = tokenService;
    }

    public async Task<Guid?> RegisterAsync(RegisterRequest data)
    {
        var email = data.Email.Trim().ToLowerInvariant();

        var emailExists = await db.Users.AnyAsync(
            user => user.Email == email);

        if (emailExists)
        {
            return null;
        }

        var user = User.Create(data.Name.Trim(), email);

        user.SetPasswordHash(passwordHasher.HashPassword(
            user,
            data.Password));

        db.Users.Add(user);

        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException exception)
        {
            if (exception.InnerException is PostgresException postgres &&
                postgres.SqlState == PostgresErrorCodes.UniqueViolation &&
                postgres.ConstraintName == "UX_users_Email")
            {
                db.Entry(user).State = EntityState.Detached;
                return null;
            }

            throw;
        }

        return user.Id;
    }

    public async Task<LoginResponse?> LoginAsync(LoginRequest data)
    {
        if (string.IsNullOrWhiteSpace(data.Email) ||
            string.IsNullOrEmpty(data.Password))
        {
            return null;
        }

        var email = data.Email.Trim().ToLowerInvariant();

        var user = await db.Users.SingleOrDefaultAsync(
            user => user.Email == email);

        if (user == null)
        {
            return null;
        }

        var passwordResult = passwordHasher.VerifyHashedPassword(
            user,
            user.PasswordHash,
            data.Password);

        if (passwordResult == PasswordVerificationResult.Failed)
        {
            return null;
        }

        if (user.IsBanned)
        {
            throw new TicketOperationException(403, "Учетная запись заблокирована.");
        }

        return tokenService.Create(user);
    }

    public async Task<UserResponse?> GetCurrentUserAsync(Guid userId)
    {
        return await db.Users
            .AsNoTracking()
            .Where(user => user.Id == userId)
            .Select(user => new UserResponse
            {
                Id = user.Id,
                Name = user.Name,
                Email = user.Email,
                SystemRole = user.SystemRole,
                FirstName = user.FirstName,
                LastName = user.LastName,
                Patronymic = user.Patronymic,
                HasAvatar = user.AvatarData != null
            })
            .SingleOrDefaultAsync();
    }
    public async Task<UserResponse> UpdateProfileAsync(Guid userId, UpdateProfileRequest data)
    {
        var user = await RequireUserAsync(userId);
        user.UpdateProfile(data.LastName, data.FirstName, data.Patronymic);
        await db.SaveChangesAsync();
        return (await GetCurrentUserAsync(userId))!;
    }

    public async Task ChangePasswordAsync(Guid userId, ChangePasswordRequest data)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var rows = await db.Users.FromSqlInterpolated(
            $"SELECT * FROM users WHERE \"Id\" = {userId} FOR UPDATE").ToListAsync();
        var user = rows.SingleOrDefault();
        if (user == null || user.IsBanned)
            throw new TicketOperationException(401, "Пользователь недоступен.");
        if (data.NewPassword != data.ConfirmPassword)
            throw new TicketOperationException(400, "Новые пароли не совпадают.");
        var result = passwordHasher.VerifyHashedPassword(user, user.PasswordHash, data.CurrentPassword);
        if (result == PasswordVerificationResult.Failed)
            throw new TicketOperationException(400, "Текущий пароль указан неверно.");
        user.SetPasswordHash(passwordHasher.HashPassword(user, data.NewPassword));
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    public async Task SetAvatarAsync(Guid userId, byte[] data, string contentType)
    {
        var user = await RequireUserAsync(userId);
        user.SetAvatar(data, contentType);
        await db.SaveChangesAsync();
    }

    public async Task<(byte[] Data, string ContentType)?> GetAvatarAsync(Guid userId)
    {
        var avatar = await db.Users.AsNoTracking().Where(user => user.Id == userId && !user.IsBanned)
            .Select(user => new { user.AvatarData, user.AvatarContentType }).SingleOrDefaultAsync();
        if (avatar?.AvatarData == null || avatar.AvatarContentType == null) return null;
        return (avatar.AvatarData, avatar.AvatarContentType);
    }

    public async Task RemoveAvatarAsync(Guid userId)
    {
        var user = await RequireUserAsync(userId);
        user.RemoveAvatar();
        await db.SaveChangesAsync();
    }

    private async Task<User> RequireUserAsync(Guid userId)
    {
        var user = await db.Users.SingleOrDefaultAsync(user => user.Id == userId && !user.IsBanned);
        return user ?? throw new TicketOperationException(401, "Пользователь недоступен.");
    }

}