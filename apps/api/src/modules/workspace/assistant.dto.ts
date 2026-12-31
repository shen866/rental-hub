import { IsString, Matches, MaxLength } from 'class-validator';
import { ScopeSelectionDto } from '../operating-scope';
export class AssistantQuestionDto extends ScopeSelectionDto {
  @IsString() @Matches(/\S/) @MaxLength(120) question!: string;
}
export class AssistantAnswerDto {
  answer!: string;
  sources!: string[];
}
