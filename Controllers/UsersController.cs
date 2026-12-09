using Bugtrack.Api.Classes;
using Bugtrack.Api.Data;
using Bugtrack.Api.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.IdentityModel.Tokens.Jwt;

[ApiController]
[Authorize]
[Route("api/users")]
public class UsersController : ControllerBase
{
    private readonly AppDbContext db;

    public UsersController(AppDbContext db)
    {
        this.db = db;
    }

    private async Task<User?> GetAdminAsync()
    {
        var id = User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value;
        if (!Guid.TryParse(id, out var userId)) return null;
        return await db.Users.SingleOrDefaultAsync(user => user.Id == userId && user.SystemRole == SystemRole.Admin && !user.IsBanned);
    }

    [HttpGet]
    public async Task<IActionResult> Get(string sort = "name_asc", string? search = null,
        int page = 1, [FromQuery(Name = "page_size")] int pageSize = 20)
    {
        if (await GetAdminAsync() == null) return Forbid();
        if (page < 1 || pageSize < 1 || pageSize > 100 || (sort != "name_asc" && sort != "name_desc")) return BadRequest();
        var query = db.Users.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(user => user.Name.ToLower().Contains(term) || user.Email.ToLower().Contains(term));
        }
        var total = await query.CountAsync();
        var ordered = sort == "name_desc" ? query.OrderByDescending(user => user.Name.ToLower()).ThenBy(user => user.Id)
            : query.OrderBy(user => user.Name.ToLower()).ThenBy(user => user.Id);
        var items = await ordered.Skip((page - 1) * pageSize).Take(pageSize)
            .Select(user => new { user.Id, user.Name, user.Email, system_role = user.SystemRole, is_banned = user.IsBanned }).ToListAsync();
        return Ok(new { items, total, page, page_size = pageSize });
    }

    [HttpPost("{userId:guid}/ban")]
    public Task<IActionResult> Ban(Guid userId) => Change(userId, "ban");

    [HttpPost("{userId:guid}/unban")]
    public Task<IActionResult> Unban(Guid userId) => Change(userId, "unban");

    [HttpPost("{userId:guid}/admin")]
    public Task<IActionResult> GrantAdmin(Guid userId) => Change(userId, "admin");

    private async Task<IActionResult> Change(Guid userId, string action)
    {
        var admin = await GetAdminAsync();
        if (admin == null) return Forbid();
        var target = await db.Users.SingleOrDefaultAsync(user => user.Id == userId);
        if (target == null) return NotFound();
        if (action == "ban" && target.Id == admin.Id)
            return Conflict(new { message = "Нельзя заблокировать самого себя." });
        if (action == "ban") target.Ban();
        else if (action == "unban") target.Unban();
        else target.ChangeSystemRole(SystemRole.Admin);
        await db.SaveChangesAsync();
        return NoContent();
    }
}
