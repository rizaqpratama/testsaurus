import { Injectable } from '@nestjs/common';
import { IdentityFacade } from '../../../identity/public/identity.facade';
import { TicketReader } from '../../domain/ticket-reader';

@Injectable()
export class GetJiraTicketUseCase {
  constructor(
    private readonly tickets: TicketReader,
    private readonly identity: IdentityFacade,
  ) {}

  async execute(input: { ticketId: string; userId?: number }) {
    const credentials = await this.resolveCredentials(input.userId);
    return this.tickets.getTicket(input.ticketId, credentials);
  }

  private async resolveCredentials(userId?: number): Promise<{ token: string; userEmail?: string } | undefined> {
    if (!userId) return undefined;
    try {
      const credentials = await this.identity.resolveJiraCredentials(userId);
      if (credentials) {
        return { token: credentials.token, userEmail: credentials.userEmail };
      }
    } catch {
      // user not found or no credentials — fall through to env-var credentials
    }
    return undefined;
  }
}
