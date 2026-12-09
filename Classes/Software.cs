namespace Bugtrack.Api.Classes;

public class Software
{
    private Software()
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
    private string _version = "";
    public string Version
    {
        get => _version;
        private set => _version = value;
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

    public void ChangeVersion(string version)
    {
        Version = version;
    }

    public static Software Create(Guid projectId, string name, string version, string link)
    {
        return new Software
        {
            Id = Guid.NewGuid(),
            ProjectId = projectId,
            Name = name,
            Version = version,
            Link = link
        };
    }

    public void UpdateDetails(string name, string version, string link)
    {
        ChangeName(name);
        ChangeVersion(version);
        Link = link;
    }

    internal void AttachToProject(Project project)
    {
        ProjectId = project.Id;
        Project = project;
    }

}