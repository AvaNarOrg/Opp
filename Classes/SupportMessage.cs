namespace Bugtrack.Api.Classes;

public class SupportMessage
{
    private SupportMessage()
    {
    }

    private Guid _id;
    public Guid Id
    {
        get => _id;
        private set => _id = value;
    }
    private string _text = "";
    public string Text
    {
        get => _text;
        private set => _text = value;
    }
    private DateTime _createdAt;
    public DateTime CreatedAt
    {
        get => _createdAt;
        private set => _createdAt = value;
    }

    private Guid _authorId;
    public Guid AuthorId
    {
        get => _authorId;
        private set => _authorId = value;
    }
    private User _author = null!;
    public User Author
    {
        get => _author;
        private set => _author = value;
    }

    public void ChangeText(string text)
    {
        Text = text;
    }

    private readonly List<Notification> _notifications = new();
    public IReadOnlyCollection<Notification> Notifications => _notifications.AsReadOnly();

    public static SupportMessage Create(string text, User author)
    {
        var message = new SupportMessage { Id = Guid.NewGuid() };
        message.WriteText(text, author);
        return message;
    }

    public void WriteText(string text, User author)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(text);
        ArgumentNullException.ThrowIfNull(author);
        Text = text.Trim();
        AuthorId = author.Id;
        Author = author;
        if (CreatedAt == default)
        {
            CreatedAt = DateTime.UtcNow;
        }
    }

    public void WriteText(string text, User author, User recipient)
    {
        ArgumentNullException.ThrowIfNull(recipient);
        WriteText(text, author);
        if (!_notifications.Any(item => item.RecipientId == recipient.Id))
        {
            _notifications.Add(Notification.ForSupport(this, recipient,
                ReplyToId.HasValue && author.SystemRole == Bugtrack.Api.Enums.SystemRole.Admin ? $"Сообщение поддержки: {Text}" : $"Новое сообщение в поддержку от {author.Name}."));
        }
    }


    private Guid? _replyToId;
    public Guid? ReplyToId
    {
        get => _replyToId;
        private set => _replyToId = value;
    }

    private SupportMessage? _replyTo;
    public SupportMessage? ReplyTo
    {
        get => _replyTo;
        private set => _replyTo = value;
    }

    public void ReplyToMessage(SupportMessage message)
    {
        ReplyToId = message.Id;
        ReplyTo = message;
    }

}