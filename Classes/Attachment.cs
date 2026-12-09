namespace Bugtrack.Api.Classes;

public class Attachment
{
    private Attachment()
    {
    }

    private Guid _id;
    public Guid Id
    {
        get => _id;
        private set => _id = value;
    }
    private string _fileName = "";
    public string FileName
    {
        get => _fileName;
        private set => _fileName = value;
    }
    private string _type = "";
    public string Type
    {
        get => _type;
        private set => _type = value;
    }
    private string _link = "";
    public string Link
    {
        get => _link;
        private set => _link = value;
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

    public static Attachment Create(Guid ticketId, string fileName, string type, string link)
    {
        return new Attachment
        {
            Id = Guid.NewGuid(),
            TicketId = ticketId,
            FileName = fileName,
            Type = type,
            Link = link
        };
    }

    public void ChangeLink(string link)
    {
        Link = link;
    }

    internal void AttachToTicket(Ticket ticket)
    {
        TicketId = ticket.Id;
        Ticket = ticket;
    }

}