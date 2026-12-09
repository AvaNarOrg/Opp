using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

public class CreateSupportRequest
{
    [Required]
    [StringLength(10000)]
    public string Text { get; set; } = "";
}

public class SupportResponse
{
    [JsonPropertyName("reply_to_id")]
    public Guid? ReplyToId { get; set; }

    public Guid Id { get; set; }

    public string Text { get; set; } = "";

    [JsonPropertyName("created_at")]
    public DateTime CreatedAt { get; set; }

    [JsonPropertyName("author_id")]
    public Guid AuthorId { get; set; }

    [JsonPropertyName("author_name")]
    public string AuthorName { get; set; } = "";
}

public class SupportMessagesResponseDto
{
    public PaginationDto Pagination { get; set; } = new();

    public List<SupportResponse> Messages { get; set; } = new();

}
public class SupportChatResponse
{
    public Guid Id { get; set; }
    public string Subject { get; set; } = "";

    [JsonPropertyName("author_id")]
    public Guid AuthorId { get; set; }

    [JsonPropertyName("author_name")]
    public string AuthorName { get; set; } = "";

    [JsonPropertyName("author_email")]
    public string AuthorEmail { get; set; } = "";

    [JsonPropertyName("created_at")]
    public DateTime CreatedAt { get; set; }

    [JsonPropertyName("last_message_at")]
    public DateTime LastMessageAt { get; set; }

    [JsonPropertyName("message_count")]
    public int MessageCount { get; set; }

    [JsonPropertyName("unread_count")]
    public int UnreadCount { get; set; }
}

public class SupportChatsResponse
{
    public PaginationDto Pagination { get; set; } = new();
    public List<SupportChatResponse> Chats { get; set; } = new();
}

public class SupportChatMessagesResponse
{
    public SupportChatResponse Chat { get; set; } = new();
    public PaginationDto Pagination { get; set; } = new();
    public List<SupportResponse> Messages { get; set; } = new();
}
