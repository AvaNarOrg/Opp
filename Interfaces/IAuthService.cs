public interface IAuthService
{
    Task<Guid?> RegisterAsync(RegisterRequest data);
    Task<LoginResponse?> LoginAsync(LoginRequest data);
    Task<UserResponse?> GetCurrentUserAsync(Guid userId);
    Task<UserResponse> UpdateProfileAsync(Guid userId, UpdateProfileRequest data);
    Task ChangePasswordAsync(Guid userId, ChangePasswordRequest data);
    Task SetAvatarAsync(Guid userId, byte[] data, string contentType);
    Task<(byte[] Data, string ContentType)?> GetAvatarAsync(Guid userId);
    Task RemoveAvatarAsync(Guid userId);

}