using Bugtrack.Api.Enums;

namespace Bugtrack.Api.Classes;

public class Project
{
    private Project()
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
    private DateTime _createdAt;
    public DateTime CreatedAt
    {
        get => _createdAt;
        private set => _createdAt = value;
    }

    private readonly List<Software> _softwareItems = new();
    public IReadOnlyCollection<Software> SoftwareItems => _softwareItems.AsReadOnly();
    private readonly List<ProjectMember> _members = new();
    public IReadOnlyCollection<ProjectMember> Members => _members.AsReadOnly();
    private readonly List<Ticket> _tickets = new();
    public IReadOnlyCollection<Ticket> Tickets => _tickets.AsReadOnly();

    private string _description = "";
    public string Description
    {
        get => _description;
        private set => _description = value;
    }
    private string _link = "";
    public string Link
    {
        get => _link;
        private set => _link = value;
    }

    public void ChangeName(string name)
    {
        Name = name;
    }

    public void AddSoftware(Software software)
    {
        software.AttachToProject(this);

        _softwareItems.Add(software);
    }

    public void AddUser(User user, ProjectRole role)
    {
        AddMember(user.Id, role);
    }

    public void AddTicket(Ticket ticket)
    {
        ticket.AttachToProject(this);
        _tickets.Add(ticket);
    }

    public void ChangeRole(User user, ProjectRole role)
    {
        var member = Members.Single(item => item.UserId == user.Id);
        member.ChangeRole(role);
    }

    public void RemoveUser(User user)
    {
        var member = Members.Single(item => item.UserId == user.Id);
        _members.Remove(member);
    }

    public void RemoveSoftware(Software software)
    {
        _softwareItems.Remove(software);
    }

    public static Project Create(string name, string description, string link)
    {
        return new Project
        {
            Id = Guid.NewGuid(),
            Name = name,
            Description = description,
            Link = link,
            CreatedAt = DateTime.UtcNow
        };
    }

    public void UpdateDetails(string name, string description, string link)
    {
        ChangeName(name);
        Description = description;
        Link = link;
    }

    public ProjectMember AddMember(Guid userId, ProjectRole role)
    {
        var member = ProjectMember.Create(Id, userId, role);
        member.AttachToProject(this);
        _members.Add(member);
        return member;
    }

}