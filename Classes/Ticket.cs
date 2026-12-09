using Bugtrack.Api.Enums;

namespace Bugtrack.Api.Classes;

public class Ticket
{
    private Ticket()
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
    private string _description = "";
    public string Description
    {
        get => _description;
        private set => _description = value;
    }
    private string _reproductionSteps = "";
    public string ReproductionSteps
    {
        get => _reproductionSteps;
        private set => _reproductionSteps = value;
    }

    private TicketPriority _priority;
    public TicketPriority Priority
    {
        get => _priority;
        private set => _priority = value;
    }
    private TicketStatus _status = TicketStatus.New;
    public TicketStatus Status
    {
        get => _status;
        private set => _status = value;
    }

    private DateTime? _deadline;
    public DateTime? Deadline
    {
        get => _deadline;
        private set => _deadline = value;
    }
    private DateTime _createdAt;
    public DateTime CreatedAt
    {
        get => _createdAt;
        private set => _createdAt = value;
    }
    private DateTime? _archivedAt;
    public DateTime? ArchivedAt
    {
        get => _archivedAt;
        private set => _archivedAt = value;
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

    private Guid _softwareId;
    public Guid SoftwareId
    {
        get => _softwareId;
        private set => _softwareId = value;
    }
    private Software _software = null!;
    public Software Software
    {
        get => _software;
        private set => _software = value;
    }

    private Guid _creatorId;
    public Guid CreatorId
    {
        get => _creatorId;
        private set => _creatorId = value;
    }
    private User _creator = null!;
    public User Creator
    {
        get => _creator;
        private set => _creator = value;
    }

    private readonly List<Attachment> _attachments = new();
    public IReadOnlyCollection<Attachment> Attachments => _attachments.AsReadOnly();

    private readonly List<TicketAssignment> _assignments = new();
    public IReadOnlyCollection<TicketAssignment> Assignments => _assignments.AsReadOnly();

    private readonly List<TicketStatusHistory> _statusHistory = new();
    public IReadOnlyCollection<TicketStatusHistory> StatusHistory => _statusHistory.AsReadOnly();

    private string _code = "";
    public string Code
    {
        get => _code;
        private set => _code = value;
    }
    private string _expectedResult = "";
    public string ExpectedResult
    {
        get => _expectedResult;
        private set => _expectedResult = value;
    }
    private string _actualResult = "";
    public string ActualResult
    {
        get => _actualResult;
        private set => _actualResult = value;
    }
    private string _affectedVersion = "";
    public string AffectedVersion
    {
        get => _affectedVersion;
        private set => _affectedVersion = value;
    }

    private string? _planningReason;
    public string? PlanningReason
    {
        get => _planningReason;
        private set => _planningReason = value;
    }

    private string? _fixDescription;
    public string? FixDescription
    {
        get => _fixDescription;
        private set => _fixDescription = value;
    }
    private string? _commitUrl;
    public string? CommitUrl
    {
        get => _commitUrl;
        private set => _commitUrl = value;
    }
    private string? _testBuild;
    public string? TestBuild
    {
        get => _testBuild;
        private set => _testBuild = value;
    }
    private string? _fixRelease;
    public string? FixRelease
    {
        get => _fixRelease;
        private set => _fixRelease = value;
    }

    private string? _returnReason;
    public string? ReturnReason
    {
        get => _returnReason;
        private set => _returnReason = value;
    }

    public void ChangeName(string name)
    {
        Name = name;
    }

    public void ChangeDescription(string description)
    {
        Description = description;
    }

    public void ChangeReproductionSteps(string reproductionSteps)
    {
        ReproductionSteps = reproductionSteps;
    }

    public void ChangeStatus(TicketStatus status)
    {
        Status = status;
    }

    public void SetPriority(TicketPriority priority)
    {
        Priority = priority;
    }

    public void SetDeadline(DateTime? deadline)
    {
        Deadline = deadline;
    }

    public void Archive()
    {
        ArchivedAt ??= DateTime.UtcNow;
    }

    public void RestoreFromArchive()
    {
        ArchivedAt = null;
    }

    public void AddAttachment(Attachment attachment)
    {
        attachment.AttachToTicket(this);

        _attachments.Add(attachment);
    }

    public void RemoveAttachment(Attachment attachment)
    {
        _attachments.Remove(attachment);
    }

    public void Assign(User assignedBy, User assignedTo)
    {
        foreach (var assignment in Assignments)
        {
            assignment.Deactivate();
        }

        var newAssignment = TicketAssignment.Create(Id, assignedBy.Id, assignedTo.Id);
        newAssignment.AttachToTicket(this);

        _assignments.Add(newAssignment);
    }

    private bool _isDeleted;

    [System.ComponentModel.DataAnnotations.Schema.NotMapped]
    public bool IsDeleted => _isDeleted;

    public static Ticket Create(Guid projectId, Guid creatorId, string code)
    {
        return new Ticket
        {
            Id = Guid.NewGuid(),
            ProjectId = projectId,
            CreatorId = creatorId,
            Code = code,
            Status = TicketStatus.New,
            CreatedAt = DateTime.UtcNow
        };
    }

    public void UpdateDetails(string name, string description, string steps,
        string expectedResult, string actualResult, Guid softwareId,
        string affectedVersion, TicketPriority priority)
    {
        ChangeName(name);
        ChangeDescription(description);
        ChangeReproductionSteps(steps);
        ExpectedResult = expectedResult;
        ActualResult = actualResult;
        SoftwareId = softwareId;
        AffectedVersion = affectedVersion;
        SetPriority(priority);
    }

    public void SetPlanning(DateTime deadline, string reason)
    {
        SetDeadline(deadline);
        PlanningReason = reason;
    }

    public void SetFixDetails(string description, string? commitUrl,
        string? testBuild, string? fixRelease)
    {
        FixDescription = description;
        CommitUrl = commitUrl;
        TestBuild = testBuild;
        FixRelease = fixRelease;
    }

    public void SetReturnReason(string reason)
    {
        ReturnReason = reason;
    }

    public void SetFixRelease(string release)
    {
        FixRelease = release;
    }

    public void DeleteFromArchive()
    {
        if (ArchivedAt == null || Status != TicketStatus.Closed)
        {
            throw new InvalidOperationException("Удалить можно только закрытый архивный тикет.");
        }
        _isDeleted = true;
    }

    internal void AttachToProject(Project project)
    {
        ProjectId = project.Id;
        Project = project;
    }

}