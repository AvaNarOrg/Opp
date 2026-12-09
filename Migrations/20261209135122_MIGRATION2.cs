using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bugtrack.Migrations
{
    /// <inheritdoc />
    public partial class MIGRATION2 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "AvatarContentType",
                table: "users",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<byte[]>(
                name: "AvatarData",
                table: "users",
                type: "bytea",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "FirstName",
                table: "users",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsBanned",
                table: "users",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "LastName",
                table: "users",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Patronymic",
                table: "users",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ReplyToId",
                table: "support_messages",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_support_messages_ReplyToId",
                table: "support_messages",
                column: "ReplyToId");

            migrationBuilder.AddForeignKey(
                name: "FK_support_messages_support_messages_ReplyToId",
                table: "support_messages",
                column: "ReplyToId",
                principalTable: "support_messages",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_support_messages_support_messages_ReplyToId",
                table: "support_messages");

            migrationBuilder.DropIndex(
                name: "IX_support_messages_ReplyToId",
                table: "support_messages");

            migrationBuilder.DropColumn(
                name: "AvatarContentType",
                table: "users");

            migrationBuilder.DropColumn(
                name: "AvatarData",
                table: "users");

            migrationBuilder.DropColumn(
                name: "FirstName",
                table: "users");

            migrationBuilder.DropColumn(
                name: "IsBanned",
                table: "users");

            migrationBuilder.DropColumn(
                name: "LastName",
                table: "users");

            migrationBuilder.DropColumn(
                name: "Patronymic",
                table: "users");

            migrationBuilder.DropColumn(
                name: "ReplyToId",
                table: "support_messages");
        }
    }
}
