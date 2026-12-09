namespace Bugtrack.Api.Classes;

public class Notification
{
    private Notification()
    {
    }

    private Guid _id;
    public Guid Id
    {
        get => _id;
        private set => _id = value;
    }
    private string _type = "";
    public string Type
    {
        get => _type;
        private set => _type = value;
    }
    private string _text = "";
    public string Text
    {
        get => _text;
        private set => _text = value;
    }
    private bool _isRead;
    public bool IsRead
    {
        get => _isRead;
        private set => _isRead = value;
    }
    private DateTime _createdAt;
    public DateTime CreatedAt
    {
        get => _createdAt;
        private set => _createdAt = value;
    }

    private Guid _recipientId;
    public Guid RecipientId
    {
        get => _recipientId;
        private set => _recipientId = value;
    }
    private User _recipient = null!;
    public User Recipient
    {
        get => _recipient;
        private set => _recipient = value;
    }

    private Guid? _assignmentId;
    public Guid? AssignmentId
    {
        get => _assignmentId;
        private set => _assignmentId = value;
    }
    private TicketAssignment? _assignment;
    public TicketAssignment? Assignment
    {
        get => _assignment;
        private set => _assignment = value;
    }

    private Guid? _supportMessageId;
    public Guid? SupportMessageId
    {
        get => _supportMessageId;
        private set => _supportMessageId = value;
    }
    private SupportMessage? _supportMessage;
    public SupportMessage? SupportMessage
    {
        get => _supportMessage;
        private set => _supportMessage = value;
    }

    public void MarkAsRead()
    {
        IsRead = true;
    }

    public static Notification ForAssignment(Guid recipientId, Guid assignmentId, string text)
    {
        return new Notification
        {
            Id = Guid.NewGuid(),
            Type = "TicketPlanned",
            Text = text,
            RecipientId = recipientId,
            AssignmentId = assignmentId,
            CreatedAt = DateTime.UtcNow
        };
    }

    public static Notification ForEvent(Guid recipientId, string type, string text)
    {
        return new Notification
        {
            Id = Guid.NewGuid(),
            RecipientId = recipientId,
            Type = type,
            Text = text,
            CreatedAt = DateTime.UtcNow
        };
    }

    internal static Notification ForSupport(SupportMessage message, User recipient, string text)
    {
        return new Notification
        {
            Id = Guid.NewGuid(),
            Type = message.ReplyToId.HasValue && message.Author.SystemRole == Bugtrack.Api.Enums.SystemRole.Admin ? "SupportReplyCreated" : "SupportMessageCreated",
            Text = text,
            RecipientId = recipient.Id,
            SupportMessageId = message.Id,
            SupportMessage = message,
            CreatedAt = DateTime.UtcNow
        };
    }

}