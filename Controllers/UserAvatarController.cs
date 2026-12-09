using Bugtrack.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

[ApiController]
[Authorize]
public class UserAvatarController : ControllerBase
{
    private readonly AppDbContext db;
    private readonly IWebHostEnvironment environment;

    public UserAvatarController(AppDbContext db, IWebHostEnvironment environment)
    {
        this.db = db;
        this.environment = environment;
    }

    [HttpGet("api/users/{userId:guid}/avatar")]
    public async Task<IActionResult> Get(Guid userId)
    {
        var image = await db.Users.AsNoTracking().Where(user => user.Id == userId)
            .Select(user => new { user.AvatarData, user.AvatarContentType }).SingleOrDefaultAsync();
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        if (image?.AvatarData == null || image.AvatarContentType == null) return NotFound();
        return File(image.AvatarData, image.AvatarContentType);
    }

    [AllowAnonymous]
    [HttpGet("assets/{name}")]
    public IActionResult Asset(string name)
    {
        var types = new Dictionary<string, string>
        {
            ["no_avatar.jpg"] = "image/jpeg", ["delete_icon.jpg"] = "image/jpeg", ["leave_icon.webp"] = "image/webp"
        };
        if (!types.TryGetValue(name, out var type)) return NotFound();
        var path = Path.Combine(environment.ContentRootPath, name);
        if (!System.IO.File.Exists(path)) path = Path.Combine(environment.WebRootPath, name);
        if (!System.IO.File.Exists(path)) return NotFound();
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return PhysicalFile(path, type);
    }
}
