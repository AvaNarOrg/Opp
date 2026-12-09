using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

public class UpdateProfileRequest
{
    [Required, StringLength(100)]
    [JsonPropertyName("last_name")]
    public string LastName { get; set; } = "";

    [Required, StringLength(100)]
    [JsonPropertyName("first_name")]
    public string FirstName { get; set; } = "";

    [StringLength(100)]
    public string? Patronymic { get; set; }
}

public class ChangePasswordRequest
{
    [Required]
    [JsonPropertyName("current_password")]
    public string CurrentPassword { get; set; } = "";

    [Required, Password, StringLength(128, MinimumLength = 8)]
    [JsonPropertyName("new_password")]
    public string NewPassword { get; set; } = "";

    [Required, StringLength(128)]
    [Compare(nameof(NewPassword), ErrorMessage = "Новые пароли не совпадают.")]
    [JsonPropertyName("confirm_password")]
    public string ConfirmPassword { get; set; } = "";
}
