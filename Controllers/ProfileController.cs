using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.IdentityModel.Tokens.Jwt;

[ApiController]
[Authorize]
[Route("api/me")]
public class ProfileController : ControllerBase
{
    private readonly IAuthService authService;

    public ProfileController(IAuthService authService)
    {
        this.authService = authService;
    }

    [HttpPut]
    public Task<IActionResult> Update(UpdateProfileRequest data)
    {
        return ExecuteAsync(async () => Ok(await authService.UpdateProfileAsync(GetUserId(), data)));
    }

    [HttpPost("password")]
    public Task<IActionResult> ChangePassword(ChangePasswordRequest data)
    {
        return ExecuteAsync(async () =>
        {
            await authService.ChangePasswordAsync(GetUserId(), data);
            return NoContent();
        });
    }

    [HttpGet("avatar")]
    public Task<IActionResult> GetAvatar()
    {
        return ExecuteAsync(async () =>
        {
            var avatar = await authService.GetAvatarAsync(GetUserId());
            if (avatar == null) return NotFound();
            Response.Headers.CacheControl = "private, no-store";
            Response.Headers["X-Content-Type-Options"] = "nosniff";
            return File(avatar.Value.Data, avatar.Value.ContentType);
        });
    }

    [HttpPut("avatar")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(3 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 3 * 1024 * 1024)]
    public Task<IActionResult> UploadAvatar([FromForm] IFormFile file)
    {
        return ExecuteAsync(async () =>
        {
            if (file.Length == 0 || file.Length > 2 * 1024 * 1024)
                throw new TicketOperationException(400, "Выберите изображение размером до 2 МБ.");
            await using var stream = new MemoryStream();
            await file.CopyToAsync(stream);
            var bytes = stream.ToArray();
            var type = GetImageType(bytes);
            if (type == null)
                throw new TicketOperationException(400, "Разрешены изображения PNG, JPG и WEBP.");
            await authService.SetAvatarAsync(GetUserId(), bytes, type);
            return NoContent();
        });
    }

    [HttpDelete("avatar")]
    public Task<IActionResult> RemoveAvatar()
    {
        return ExecuteAsync(async () =>
        {
            await authService.RemoveAvatarAsync(GetUserId());
            return NoContent();
        });
    }

    private static string? GetImageType(byte[] bytes)
    {
        if (bytes.Length >= 24 && bytes.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }) &&
            bytes.AsSpan(12, 4).SequenceEqual("IHDR"u8)) return "image/png";
        if (bytes.Length >= 4 && bytes[0] == 255 && bytes[1] == 216 && bytes[2] == 255) return "image/jpeg";
        if (bytes.Length >= 12 && bytes.AsSpan(0, 4).SequenceEqual("RIFF"u8) &&
            bytes.AsSpan(8, 4).SequenceEqual("WEBP"u8)) return "image/webp";
        return null;
    }

    private Guid GetUserId()
    {
        if (!Guid.TryParse(User.FindFirst(JwtRegisteredClaimNames.Sub)?.Value, out var userId))
            throw new TicketOperationException(401, "Требуется вход.");
        return userId;
    }

    private async Task<IActionResult> ExecuteAsync(Func<Task<IActionResult>> action)
    {
        try { return await action(); }
        catch (TicketOperationException exception)
        {
            return StatusCode(exception.StatusCode, new { message = exception.Message });
        }
    }
}
