public interface ISupportService
{
    Task<SupportResponse> CreateAsync(Guid userId, CreateSupportRequest data);

    Task<SupportMessagesResponseDto> GetAsync(Guid userId, int page, int perPage);

    Task<SupportResponse> GetByIdAsync(Guid userId, Guid messageId);
    Task<SupportResponse> ReplyAsync(Guid adminId, Guid messageId, CreateSupportRequest data);

    Task<SupportChatsResponse> GetChatsAsync(Guid userId, int page, int perPage);
    Task<SupportChatMessagesResponse> GetChatMessagesAsync(Guid userId, Guid chatId, int page, int perPage);
    Task<SupportResponse> SendChatMessageAsync(Guid userId, Guid chatId, CreateSupportRequest data);
    Task MarkChatReadAsync(Guid userId, Guid chatId, DateTime? through);
}