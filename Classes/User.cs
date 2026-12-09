using System.Text.Json.Serialization;
using Bugtrack.Api.Enums;
using Microsoft.AspNetCore.Identity;

namespace Bugtrack.Api.Classes;

public class User
{
    private User()
    {
    }

    private Guid _id;
    public Guid Id
    {
        get => _id;
        private set => _id = value;
    }
    private string _name = "";
    public string Name
    {
        get => _name;
        private set => _name = value;
    }
    private string _email = "";
    public string Email
    {
        get => _email;
        private set => _email = value;
    }

    private string _passwordHash = "";
    [JsonIgnore]
    public string PasswordHash
    {
        get => _passwordHash;
        private set => _passwordHash = value;
    }

    private SystemRole _systemRole = SystemRole.User;
    public SystemRole SystemRole
    {
        get => _systemRole;
        private set => _systemRole = value;
    }

    public void ChangeName(string name)
    {
        Name = name;
    }

    public void ChangePassword(string password)
    {
        var passwordHasher = new PasswordHasher<User>();
        PasswordHash = passwordHasher.HashPassword(this, password);
    }

    public void ChangeSystemRole(SystemRole role)
    {
        SystemRole = role;
    }

    public static User Create(string name, string email)
    {
        return new User
        {
            Id = Guid.NewGuid(),
            Name = name,
            Email = email,
            SystemRole = SystemRole.User
        };
    }

    public void SetPasswordHash(string passwordHash)
    {
        PasswordHash = passwordHash;
    }


    private bool _isBanned;
    public bool IsBanned
    {
        get => _isBanned;
        private set => _isBanned = value;
    }

    public void Ban()
    {
        IsBanned = true;
    }

    public void Unban()
    {
        IsBanned = false;
    }


    private string? _firstName;
    public string? FirstName
    {
        get => _firstName;
        private set => _firstName = value;
    }

    private string? _lastName;
    public string? LastName
    {
        get => _lastName;
        private set => _lastName = value;
    }

    private string? _patronymic;
    public string? Patronymic
    {
        get => _patronymic;
        private set => _patronymic = value;
    }

    private byte[]? _avatarData;
    [JsonIgnore]
    public byte[]? AvatarData
    {
        get => _avatarData;
        private set => _avatarData = value;
    }

    private string? _avatarContentType;
    [JsonIgnore]
    public string? AvatarContentType
    {
        get => _avatarContentType;
        private set => _avatarContentType = value;
    }

    public void UpdateProfile(string lastName, string firstName, string? patronymic)
    {
        LastName = lastName.Trim();
        FirstName = firstName.Trim();
        Patronymic = string.IsNullOrWhiteSpace(patronymic) ? null : patronymic.Trim();
        ChangeName(string.Join(" ", new[] { LastName, FirstName, Patronymic }.Where(value => !string.IsNullOrEmpty(value))));
    }

    public void SetAvatar(byte[] data, string contentType)
    {
        AvatarData = data;
        AvatarContentType = contentType;
    }

    public void RemoveAvatar()
    {
        AvatarData = null;
        AvatarContentType = null;
    }

}