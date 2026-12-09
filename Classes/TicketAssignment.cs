namespace Bugtrack.Api.Classes;

public class TicketAssignment
{
    private TicketAssignment()
    {
    }

    private Guid _id;
    public Guid Id
    {
        get => _id;
        private set => _id = value;
    }
    private DateTime _assignedAt;
    public DateTime AssignedAt
    {
        get => _assignedAt;
        private set => _assignedAt = value;
    }
    private bool _isActive;
    public bool IsActive
    {
        get => _isActive;
        private set => _isActive = value;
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

    private Guid _assignedById;
    public Guid AssignedById
    {
        get => _assignedById;
        private set => _assignedById = value;
    }
    private User _assignedBy = null!;
    public User AssignedBy
    {
        get => _assignedBy;
        private set => _assignedBy = value;
    }

    private Guid _assignedToId;
    public Guid AssignedToId
    {
        get => _assignedToId;
        private set => _assignedToId = value;
    }
    private User _assignedTo = null!;
    public User AssignedTo
    {
        get => _assignedTo;
        private set => _assignedTo = value;
    }

    public static TicketAssignment Create(Guid ticketId, Guid assignedById, Guid assignedToId)
    {
        return new TicketAssignment
        {
            Id = Guid.NewGuid(),
            TicketId = ticketId,
            AssignedById = assignedById,
            AssignedToId = assignedToId,
            AssignedAt = DateTime.UtcNow,
            IsActive = true
        };
    }

    public void Deactivate()
    {
        IsActive = false;
    }

    internal void AttachToTicket(Ticket ticket)
    {
        TicketId = ticket.Id;
        Ticket = ticket;
    }

}