using Bugtrack.Api.Enums;

namespace Bugtrack.Api.Classes;

public class TicketStatusHistory
{
    private TicketStatusHistory()
    {
    }

    private Guid _id;
    public Guid Id
    {
        get => _id;
        private set => _id = value;
    }

    private TicketStatus _oldStatus;
    public TicketStatus OldStatus
    {
        get => _oldStatus;
        private set => _oldStatus = value;
    }
    private TicketStatus _newStatus;
    public TicketStatus NewStatus
    {
        get => _newStatus;
        private set => _newStatus = value;
    }

    private DateTime _changedAt;
    public DateTime ChangedAt
    {
        get => _changedAt;
        private set => _changedAt = value;
    }

    private Guid _ticketId;
    public Guid TicketId
    {
        get => _ticketId;
        private set => _ticketId = value;
    }
    private Ticket _ticket = null!;
    public Ticket Ticket
    {
        get => _ticket;
        private set => _ticket = value;
    }

    private Guid _editorId;
    public Guid EditorId
    {
        get => _editorId;
        private set => _editorId = value;
    }
    private User _editor = null!;
    public User Editor
    {
        get => _editor;
        private set => _editor = value;
    }

    public static TicketStatusHistory Create(Guid ticketId, Guid editorId,
        TicketStatus oldStatus, TicketStatus newStatus)
    {
        return new TicketStatusHistory
        {
            Id = Guid.NewGuid(),
            TicketId = ticketId,
            EditorId = editorId,
            OldStatus = oldStatus,
            NewStatus = newStatus,
            ChangedAt = DateTime.UtcNow
        };
    }

}