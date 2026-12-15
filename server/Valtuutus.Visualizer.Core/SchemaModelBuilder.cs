using System.Globalization;
using System.Text.RegularExpressions;
using Antlr4.Runtime;
using Antlr4.Runtime.Misc;
using Antlr4.Runtime.Tree;
using Microsoft.Extensions.DependencyInjection;
using Valtuutus.Core.Configuration;
using Valtuutus.Lang;

namespace Valtuutus.Visualizer.Core;

/// <summary>Schema text to SchemaResponse. Syntax errors come from the ANTLR parse, semantic errors from Valtuutus itself.</summary>
public static partial class SchemaModelBuilder
{
    public static SchemaResponse Build(string schemaText)
    {
        var syntaxErrors = new ErrorCollector();
        var model = ParseModel(schemaText, syntaxErrors);
        if (syntaxErrors.Errors.Count > 0)
            return SchemaResponse.Failure(syntaxErrors.Errors);

        var semanticErrors = SemanticErrors(schemaText);
        return semanticErrors.Count > 0 ? SchemaResponse.Failure(semanticErrors) : SchemaResponse.Success(model);
    }

    /// <summary>Runs the real schema reader; returns its errors, or an empty list when the schema is valid.</summary>
    public static IReadOnlyList<LangError> SemanticErrors(string schemaText)
    {
        try
        {
            new ServiceCollection().AddValtuutusCore(schemaText);
            return [];
        }
        catch (InvalidOperationException ex)
        {
            return ErrorsFromMessage(ex.Message);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The reader can throw outside its error list on schemas it does not guard against (e.g. a boolean literal argument).
            return [new LangError(1, 0, $"Schema could not be loaded: {ex.Message}")];
        }
    }

    // SchemaReader is internal, so the only public channel for its errors is the exception text:
    // "Line {Line}:{StartPos} {Message}" entries joined by ",". Split only where a new entry starts.
    private static List<LangError> ErrorsFromMessage(string message)
    {
        var errors = new List<LangError>();
        foreach (var part in EntrySplit().Split(message))
        {
            var m = EntryPattern().Match(part);
            errors.Add(m.Success
                ? new LangError(int.Parse(m.Groups[1].Value), int.Parse(m.Groups[2].Value), m.Groups[3].Value.Trim())
                : new LangError(1, 0, part.Trim()));
        }
        return errors;
    }

    [GeneratedRegex(@",(?=Line \d+:\d+ )")]
    private static partial Regex EntrySplit();

    [GeneratedRegex(@"^Line (\d+):(\d+) (.*)$", RegexOptions.Singleline)]
    private static partial Regex EntryPattern();

    private sealed class ErrorCollector : BaseErrorListener, IAntlrErrorListener<int>
    {
        public List<LangError> Errors { get; } = [];

        public override void SyntaxError(TextWriter output, IRecognizer recognizer, IToken offendingSymbol, int line,
            int charPositionInLine, string msg, RecognitionException e) =>
            Errors.Add(new LangError(line, charPositionInLine, msg));

        void IAntlrErrorListener<int>.SyntaxError(TextWriter output, IRecognizer recognizer, int offendingSymbol,
            int line, int charPositionInLine, string msg, RecognitionException e) =>
            Errors.Add(new LangError(line, charPositionInLine, msg));
    }

    private static SchemaModel ParseModel(string text, ErrorCollector errors)
    {
        var lexer = new ValtuutusLexer(new AntlrInputStream(text));
        lexer.RemoveErrorListeners();
        lexer.AddErrorListener(errors);
        var parser = new ValtuutusParser(new CommonTokenStream(lexer));
        parser.RemoveErrorListeners();
        parser.AddErrorListener(errors);

        var schema = parser.schema();
        if (errors.Errors.Count > 0)
            return new SchemaModel([], []);

        return new SchemaModel(
            schema.entityDefinition().Select(ToEntity).ToList(),
            schema.functionDefinition().Select(ToFunction).ToList());
    }

    private static EntityModel ToEntity(ValtuutusParser.EntityDefinitionContext ctx)
    {
        var body = ctx.entityBody();
        return new EntityModel(
            ctx.ID().GetText(),
            ctx.Start.Line,
            body.relationDefinition().Select(ToRelation).ToList(),
            body.attributeDefinition().Select(a => new AttributeModel(a.ID().GetText(), a.Start.Line, a.type().GetText())).ToList(),
            body.permissionDefinition().Select(ToPermission).ToList());
    }

    private static RelationModel ToRelation(ValtuutusParser.RelationDefinitionContext ctx) =>
        new(ctx.ID().GetText(), ctx.Start.Line,
            ctx.relationMember().Select(m =>
            {
                var ids = m.ID();
                return new RelationTarget(ids[0].GetText(), ids.Length > 1 ? ids[1].GetText() : null);
            }).ToList());

    private static PermissionModel ToPermission(ValtuutusParser.PermissionDefinitionContext ctx)
    {
        var expr = ctx.permissionExpression();
        return new PermissionModel(ctx.ID().GetText(), ctx.Start.Line, SourceText(expr), ToExpr(expr));
    }

    private static FunctionModel ToFunction(ValtuutusParser.FunctionDefinitionContext ctx)
    {
        var list = ctx.parameterList();
        var ids = list.ID();
        var types = list.type();
        var parameters = ids.Select((id, i) => new ParamModel(id.GetText(), types[i].GetText())).ToList();
        return new FunctionModel(ctx.ID().GetText(), ctx.Start.Line, parameters, SourceText(ctx.functionBody()));
    }

    private static string SourceText(ParserRuleContext ctx) =>
        ctx.Start.InputStream.GetText(Interval.Of(ctx.Start.StartIndex, ctx.Stop.StopIndex));

    private static Expr ToExpr(ValtuutusParser.PermissionExpressionContext ctx) => ctx switch
    {
        ValtuutusParser.OrPermissionExpressionContext or => new OrExpr(Flatten<ValtuutusParser.OrPermissionExpressionContext>(or)),
        ValtuutusParser.AndPermissionExpressionContext and => new AndExpr(Flatten<ValtuutusParser.AndPermissionExpressionContext>(and)),
        ValtuutusParser.NotPermissionExpressionContext not => new NotExpr(ToExpr(not.permissionExpression())),
        ValtuutusParser.ParenthesisPermissionExpressionContext p => ToExpr(p.permissionExpression()),
        ValtuutusParser.FunctionCallPermissionExpressionContext f => ToCall(f.functionCall()),
        ValtuutusParser.IdentifierPermissionExpressionContext id => id.ID().Length == 2
            ? new WalkExpr(id.ID(0).GetText(), id.ID(1).GetText())
            : new RefExpr(id.ID(0).GetText()),
        _ => throw new InvalidOperationException($"Unhandled expression {ctx.GetType().Name}"),
    };

    // `a or (b or c) or d` becomes one node with three children. Parentheses are looked through.
    private static List<Expr> Flatten<TBinary>(TBinary ctx) where TBinary : ValtuutusParser.PermissionExpressionContext
    {
        var result = new List<Expr>();
        Collect(ctx);
        return result;

        void Collect(ValtuutusParser.PermissionExpressionContext node)
        {
            var inner = node;
            while (inner is ValtuutusParser.ParenthesisPermissionExpressionContext p)
                inner = p.permissionExpression();

            if (inner is TBinary)
            {
                var operands = inner is ValtuutusParser.OrPermissionExpressionContext or
                    ? or.permissionExpression()
                    : ((ValtuutusParser.AndPermissionExpressionContext)inner).permissionExpression();
                foreach (var operand in operands)
                    Collect(operand);
            }
            else
            {
                result.Add(ToExpr(inner));
            }
        }
    }

    private static CallExpr ToCall(ValtuutusParser.FunctionCallContext ctx) =>
        new(ctx.ID().GetText(), ctx.argumentList().argument().Select(ToArg).ToList());

    private static Arg ToArg(ValtuutusParser.ArgumentContext ctx)
    {
        if (ctx.ID() is { } id) return new AttributeArg(id.GetText());
        if (ctx.contextAccess() is { } access) return new ContextArg(access.ID().GetText());
        var lit = ctx.literal();
        if (lit.STRING_LITERAL() is { } s) return new LiteralArg(Unquote(s.GetText()));
        if (lit.INT_LITERAL() is { } i) return new LiteralArg(long.Parse(i.GetText(), CultureInfo.InvariantCulture));
        if (lit.DECIMAL_LITERAL() is { } d) return new LiteralArg(decimal.Parse(d.GetText(), CultureInfo.InvariantCulture));
        return new LiteralArg(lit.BOOLEAN_LITERAL().GetText() == "true");
    }

    private static string Unquote(string literal) =>
        Regex.Replace(literal[1..^1], @"\\(.)", "$1");
}
