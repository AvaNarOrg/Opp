using Bugtrack.Api.Enums;

namespace Bugtrack.Api.Classes;

public class ProjectMember
{
    private ProjectMember()
    {
    }

    private Guid _projectId;
    public Guid ProjectId
    {
        get => _projectId;
        private set => _projectId = value;
    }
    private Project _project = null!;
    public Project Project
    {
        get => _project;
        private set => _project = value;
    }

    private Guid _userId;
    public Guid UserId
    {
        get => _userId;
        private set => _userId = value;
    }
    private User _user = null!;
    public User User
    {
        get => _user;
        private set => _user = value;
    }

    private ProjectRole _role;
    public ProjectRole Role
    {
        get => _role;
        private set => _role = value;
    }

    public static ProjectMember Create(Guid projectId, Guid userId, ProjectRole role)
    {
        return new ProjectMember
        {
            ProjectId = projectId,
            UserId = userId,
            Role = role
        };
    }

    public void ChangeRole(ProjectRole role)
    {
        Role = role;
    }

    internal void AttachToProject(Project project)
    {
        ProjectId = project.Id;
        Project = project;
    }

}